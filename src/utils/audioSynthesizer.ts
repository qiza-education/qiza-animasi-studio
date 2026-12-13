/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - VOICE & AUDIO PREVIEW ENGINE
 * File: src/utils/audioSynthesizer.ts
 */

import { VoicePreviewPreset } from '../types';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function stopVoicePreview(): void {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Memainkan efek synth Web Audio API singkat sebagai contoh intonasi/suasana suara
 */
export function playVoiceIntroSFX(preset: VoicePreviewPreset): void {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.32, now);
    master.connect(ctx.destination);

    if (preset === 'robot_lucu') {
      // Bunyi bip-bop robotik
      const freqs = [440, 660, 520, 880];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const t = now + idx * 0.08;
        osc.type = 'square';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.22, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.075);
      });
      return;
    }

    if (preset === 'musik_sfx_saja') {
      // Melodi ceria + sparkle arpeggio tanpa dialog
      const melody = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      melody.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const t = now + idx * 0.11;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.35, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.3);
      });
      return;
    }

    // Sparkle chime lembut untuk karakter lainnya
    const chimeFreqs =
      preset === 'anak_ceria'
        ? [587.33, 783.99, 1046.5]
        : preset === 'profesor_bijak'
        ? [329.63, 392.0, 523.25]
        : [440.0, 554.37, 659.25];

    chimeFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + idx * 0.09;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  } catch {
    // Abaikan bila Web Audio belum tersedia
  }
}

/**
 * Memainkan contoh suara karakter dengan Web Speech API (id-ID) + Web Audio API
 */
export function playVoiceSample(
  preset: VoicePreviewPreset,
  sampleText: string,
  pitch: number,
  rate: number
): Promise<void> {
  stopVoicePreview();
  playVoiceIntroSFX(preset);

  if (preset === 'musik_sfx_saja') {
    return new Promise((resolve) => setTimeout(resolve, 900));
  }

  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) {
      setTimeout(resolve, 1400);
      return;
    }

    const speakDelay = preset === 'robot_lucu' ? 320 : 180;
    window.setTimeout(() => {
      const utterance = new SpeechSynthesisUtterance(sampleText);
      utterance.lang = 'id-ID';
      utterance.pitch = pitch;
      utterance.rate = rate;

      const voices = window.speechSynthesis.getVoices();
      const idVoice = voices.find(
        (v) => v.lang.toLowerCase().startsWith('id') || v.lang.toLowerCase().includes('indones')
      );
      if (idVoice) {
        utterance.voice = idVoice;
      }

      let resolved = false;
      const done = () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
      };

      utterance.onend = done;
      utterance.onerror = done;
      window.setTimeout(done, 5500);
      window.speechSynthesis.speak(utterance);
    }, speakDelay);
  });
}

export function playCelebrationFanfare(): void {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.3, now);
    master.connect(ctx.destination);

    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + idx * 0.09;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  } catch {
    // Abaikan bila Web Audio belum diizinkan
  }
}
