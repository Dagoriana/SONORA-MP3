import type {CaptureSourceMode} from '../types';

export interface CleanAudioCaptureResult {
  stream: MediaStream;
  audioTrack: MediaStreamTrack;
  localAudioSuppressed: boolean;
  sampleRate: number;
}

export interface RecordedAudioOutput {
  blob: Blob;
  extension: 'wav' | 'webm';
  mimeType: string;
  sampleRate: number;
  isLosslessPcm: boolean;
}

export interface LosslessStreamRecorder {
  stop: () => Promise<RecordedAudioOutput>;
  isActive: () => boolean;
}

export async function requestCleanAudioCaptureStream(
  silentCapture = true,
  sourceMode: CaptureSourceMode = 'sdk',
): Promise<CleanAudioCaptureResult> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Tu navegador no soporta captura directa de audio.');
  }

  const baseAudioConstraints: MediaTrackConstraints = {
    sampleRate: {ideal: 48000},
    sampleSize: {ideal: 24},
    channelCount: {ideal: 2},
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  };

  let displayStream: MediaStream;

  const isDesktop = sourceMode === 'desktop';

  try {
    displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: isDesktop
        ? baseAudioConstraints
        : ({
            ...baseAudioConstraints,
            suppressLocalAudioPlayback: silentCapture,
          } as MediaTrackConstraints),
      ...(isDesktop
        ? {systemAudio: 'include', monitorTypeSurfaces: 'include'}
        : {preferCurrentTab: true, selfBrowserSurface: 'include'}),
    } as MediaStreamConstraints);
  } catch (err: any) {
    if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') {
      throw err;
    }
    // Fallback for browsers that reject newer Screen Capture constraint keys
    displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: {
        sampleRate: 48000,
        channelCount: 2,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      } as MediaTrackConstraints,
      ...(isDesktop ? {} : {preferCurrentTab: true}),
    } as MediaStreamConstraints);
  }

  const audioTracks = displayStream.getAudioTracks();
  if (audioTracks.length === 0) {
    displayStream.getTracks().forEach((t) => t.stop());
    throw new Error(
      isDesktop
        ? 'Debes elegir "Toda la pantalla" y marcar "Compartir audio del sistema" para capturar desde tu Spotify de PC.'
        : 'Debes marcar "Compartir audio" para capturar las pistas limpias sin altavoces.',
    );
  }

  displayStream.getVideoTracks().forEach((t) => t.stop());
  const audioTrack = audioTracks[0];

  if (audioTrack.applyConstraints) {
    try {
      await audioTrack.applyConstraints({
        ...(!isDesktop && silentCapture ? {suppressLocalAudioPlayback: true} : {}),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      } as MediaTrackConstraints);
    } catch {
      // Browser does not allow updating constraints dynamically
    }
  }

  const settings = (audioTrack.getSettings?.() || {}) as MediaTrackSettings & {
    suppressLocalAudioPlayback?: boolean;
  };
  const localAudioSuppressed = Boolean(settings.suppressLocalAudioPlayback);
  const sampleRate =
    typeof settings.sampleRate === 'number' && settings.sampleRate > 0
      ? settings.sampleRate
      : 48000;

  return {
    stream: new MediaStream(audioTracks),
    audioTrack,
    localAudioSuppressed,
    sampleRate,
  };
}

function encodeFloatChannelsToPcm24(
  left: Float32Array,
  right: Float32Array,
): Uint8Array {
  const frameCount = left.length;
  const bytes = new Uint8Array(frameCount * 6);
  let offset = 0;

  for (let i = 0; i < frameCount; i++) {
    const l = Math.max(-1, Math.min(1, left[i] || 0));
    const r = Math.max(-1, Math.min(1, right[i] || 0));

    const li = l < 0 ? Math.round(l * 8388608) : Math.round(l * 8388607);
    const ri = r < 0 ? Math.round(r * 8388608) : Math.round(r * 8388607);

    bytes[offset++] = li & 0xff;
    bytes[offset++] = (li >> 8) & 0xff;
    bytes[offset++] = (li >> 16) & 0xff;

    bytes[offset++] = ri & 0xff;
    bytes[offset++] = (ri >> 8) & 0xff;
    bytes[offset++] = (ri >> 16) & 0xff;
  }

  return bytes;
}

function buildWav24Header(pcmByteLength: number, sampleRate: number): Uint8Array {
  const numChannels = 2;
  const bitsPerSample = 24;
  const blockAlign = (numChannels * bitsPerSample) / 8; // 6 bytes
  const byteRate = sampleRate * blockAlign;

  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);

  const writeAscii = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // IEEE/PCM format = 1 (uncompressed)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmByteLength, true);

  return new Uint8Array(buffer);
}

const WORKLET_PROCESSOR_CODE = `
class SonoraPcm24Processor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._stopped = false;
    this._chunkFrames = 4096;
    this._bufL = new Float32Array(this._chunkFrames);
    this._bufR = new Float32Array(this._chunkFrames);
    this._writeIdx = 0;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === 'flush') {
        this._flush();
        this._stopped = true;
        this.port.postMessage({ type: 'flushed' });
      }
    };
  }
  _flush() {
    if (this._writeIdx === 0) return;
    const count = this._writeIdx;
    const out = new Uint8Array(count * 6);
    let offset = 0;
    for (let i = 0; i < count; i++) {
      let l = this._bufL[i];
      let r = this._bufR[i];
      if (l > 1) l = 1; else if (l < -1) l = -1;
      if (r > 1) r = 1; else if (r < -1) r = -1;
      const li = l < 0 ? Math.round(l * 8388608) : Math.round(l * 8388607);
      const ri = r < 0 ? Math.round(r * 8388608) : Math.round(r * 8388607);
      out[offset++] = li & 0xff;
      out[offset++] = (li >> 8) & 0xff;
      out[offset++] = (li >> 16) & 0xff;
      out[offset++] = ri & 0xff;
      out[offset++] = (ri >> 8) & 0xff;
      out[offset++] = (ri >> 16) & 0xff;
    }
    this._writeIdx = 0;
    this.port.postMessage({ type: 'pcm', buffer: out.buffer }, [out.buffer]);
  }
  process(inputs) {
    if (this._stopped) return false;
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch0 = input[0];
    const ch1 = input[1] || input[0];
    const len = ch0.length;
    for (let i = 0; i < len; i++) {
      this._bufL[this._writeIdx] = ch0[i];
      this._bufR[this._writeIdx] = ch1[i];
      this._writeIdx++;
      if (this._writeIdx >= this._chunkFrames) {
        this._flush();
      }
    }
    return true;
  }
}
registerProcessor('sonora-pcm24-processor', SonoraPcm24Processor);
`;

/**
 * Captures the live MediaStream directly as uncompressed 24-bit Stereo WAV PCM
 * via Web Audio API (no lossy Opus/WebM intermediate re-compression), preserving
 * full dynamic range and frequency response up to Nyquist (24 kHz at 48 kHz).
 */
export async function createLosslessStreamRecorder(
  stream: MediaStream,
  options?: {
    onAnalyserReady?: (analyser: AnalyserNode) => void;
  },
): Promise<LosslessStreamRecorder> {
  const trackSettings = stream.getAudioTracks()[0]?.getSettings?.();
  const targetSampleRate =
    typeof trackSettings?.sampleRate === 'number' && trackSettings.sampleRate > 0
      ? trackSettings.sampleRate
      : 48000;

  if (typeof AudioContext !== 'undefined') {
    try {
      const audioCtx = new AudioContext({
        sampleRate: targetSampleRate,
        latencyHint: 'playback',
      });
      await audioCtx.resume().catch(() => {});

      const actualSampleRate = audioCtx.sampleRate || targetSampleRate;
      const source = audioCtx.createMediaStreamSource(stream);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      silentGain.connect(audioCtx.destination);

      if (options?.onAnalyserReady) {
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        options.onAnalyserReady(analyser);
      }

      const pcmChunks: Uint8Array[] = [];
      let totalPcmBytes = 0;
      let active = true;

      if (audioCtx.audioWorklet && typeof Blob !== 'undefined') {
        const workletBlob = new Blob([WORKLET_PROCESSOR_CODE], {
          type: 'application/javascript',
        });
        const workletUrl = URL.createObjectURL(workletBlob);
        try {
          await audioCtx.audioWorklet.addModule(workletUrl);
        } finally {
          URL.revokeObjectURL(workletUrl);
        }

        const workletNode = new AudioWorkletNode(audioCtx, 'sonora-pcm24-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 2,
          channelCountMode: 'explicit',
        });

        let flushResolver: (() => void) | null = null;
        workletNode.port.onmessage = (ev) => {
          if (ev.data?.type === 'pcm' && ev.data.buffer) {
            const chunk = new Uint8Array(ev.data.buffer);
            pcmChunks.push(chunk);
            totalPcmBytes += chunk.byteLength;
          } else if (ev.data?.type === 'flushed') {
            flushResolver?.();
            flushResolver = null;
          }
        };

        source.connect(workletNode);
        workletNode.connect(silentGain);

        let stopPromise: Promise<RecordedAudioOutput> | null = null;
        return {
          isActive: () => active,
          stop: () => {
            if (stopPromise) return stopPromise;
            active = false;
            stopPromise = (async () => {
              await new Promise<void>((resolve) => {
                flushResolver = resolve;
                const fallbackTimer = window.setTimeout(resolve, 400);
                workletNode.port.postMessage({type: 'flush'});
                const origResolve = flushResolver;
                flushResolver = () => {
                  window.clearTimeout(fallbackTimer);
                  origResolve();
                };
              });
              try {
                source.disconnect();
                workletNode.disconnect();
                silentGain.disconnect();
              } catch {
                // Ignore disconnect errors
              }
              await audioCtx.close().catch(() => {});

              const header = buildWav24Header(totalPcmBytes, actualSampleRate);
              const blobParts: BlobPart[] = [
                header as unknown as BlobPart,
                ...(pcmChunks as unknown as BlobPart[]),
              ];
              return {
                blob: new Blob(blobParts, {type: 'audio/wav'}),
                extension: 'wav',
                mimeType: 'audio/wav',
                sampleRate: actualSampleRate,
                isLosslessPcm: true,
              };
            })();
            return stopPromise;
          },
        };
      }

      // ScriptProcessorNode fallback for environments without AudioWorklet
      const scriptNode = audioCtx.createScriptProcessor(4096, 2, 2);
      scriptNode.onaudioprocess = (ev) => {
        if (!active) return;
        const left = ev.inputBuffer.getChannelData(0);
        const right =
          ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : left;
        const chunk = encodeFloatChannelsToPcm24(left, right);
        pcmChunks.push(chunk);
        totalPcmBytes += chunk.byteLength;
      };
      source.connect(scriptNode);
      scriptNode.connect(silentGain);

      let stopPromise: Promise<RecordedAudioOutput> | null = null;
      return {
        isActive: () => active,
        stop: () => {
          if (stopPromise) return stopPromise;
          active = false;
          stopPromise = (async () => {
            try {
              source.disconnect();
              scriptNode.disconnect();
              silentGain.disconnect();
            } catch {
              // Ignore
            }
            await audioCtx.close().catch(() => {});
            const header = buildWav24Header(totalPcmBytes, actualSampleRate);
            const blobParts: BlobPart[] = [
              header as unknown as BlobPart,
              ...(pcmChunks as unknown as BlobPart[]),
            ];
            return {
              blob: new Blob(blobParts, {type: 'audio/wav'}),
              extension: 'wav',
              mimeType: 'audio/wav',
              sampleRate: actualSampleRate,
              isLosslessPcm: true,
            };
          })();
          return stopPromise;
        },
      };
    } catch {
      // Fall through to MediaRecorder fallback below
    }
  }

  // Fallback: high-bitrate MediaRecorder if Web Audio capture cannot initialize
  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';
  const recorder = new MediaRecorder(stream, {
    mimeType,
    audioBitsPerSecond: 384000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  let active = true;
  const stoppedPromise = new Promise<RecordedAudioOutput>((resolve) => {
    recorder.onstop = () => {
      active = false;
      resolve({
        blob: new Blob(chunks, {type: mimeType}),
        extension: 'webm',
        mimeType,
        sampleRate: targetSampleRate,
        isLosslessPcm: false,
      });
    };
  });
  recorder.start(250);

  return {
    isActive: () => active && recorder.state !== 'inactive',
    stop: async () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      return stoppedPromise;
    },
  };
}
