/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - CENTRAL MEDIA ASSET REGISTRY
 * File: src/config/mediaAssets.ts
 *
 * Isi URL atau path gambar lokal (mis. "/assets/styles/cartoon3d.webp") di sini
 * untuk mengganti ilustrasi SVG bawaan tanpa menyentuh komponen UI.
 */

import { VoicePreviewPreset } from '../types';

export type VisualStyleKey =
  | 'cartoon3d'
  | 'adventureAnime'
  | 'claymation'
  | 'watercolorStorybook'
  | 'lego'
  | 'roblox'
  | 'minecraft';

export function getStyleDisplayLabel(styleValue?: string): string {
  const s = String(styleValue || '').trim().toLowerCase();
  if (!s) return 'Kartun 3D';
  if (
    s === 'lego' ||
    s === 'toy brick world' ||
    s === 'toyblocks' ||
    s === 'toy_brick' ||
    s === 'dunia balok'
  ) {
    return 'Lego';
  }
  if (s === 'roblox') return 'Roblox';
  if (s === 'minecraft') return 'Minecraft';
  return String(styleValue).trim();
}

export interface MediaAssetEntry {
  src: string;
  alt: string;
}

export const MEDIA_ASSETS = {
  styles: {
    cartoon3d: {
      src: '',
      alt: 'Ilustrasi gaya Kartun 3D (Pixar-Inspired)'
    },
    adventureAnime: {
      src: '',
      alt: 'Ilustrasi gaya Anime Petualangan'
    },
    claymation: {
      src: '',
      alt: 'Ilustrasi gaya Claymation (Animasi Tanah Liat)'
    },
    watercolorStorybook: {
      src: '',
      alt: 'Ilustrasi gaya Buku Dongeng Cat Air'
    },
    lego: {
      src: '',
      alt: 'Ilustrasi gaya Lego (Stop-motion balok plastik & minifigure)'
    },
    roblox: {
      src: '',
      alt: 'Ilustrasi gaya Roblox (Avatar kotak mulus & map warna-warni)'
    },
    minecraft: {
      src: '',
      alt: 'Ilustrasi gaya Minecraft (Voxel pixel-art serba kubus)'
    }
  } satisfies Record<VisualStyleKey, MediaAssetEntry>,

  voices: {
    anak_ceria: {
      src: '',
      alt: 'Avatar suara Anak Indonesia Ceria'
    },
    narator_dongeng: {
      src: '',
      alt: 'Avatar suara Narator Dongeng Ramah'
    },
    robot_lucu: {
      src: '',
      alt: 'Avatar suara Robot Pintar Lucu'
    },
    profesor_bijak: {
      src: '',
      alt: 'Avatar suara Profesor Bijak'
    },
    musik_sfx_saja: {
      src: '',
      alt: 'Avatar mode Tanpa Dialog (Musik & Efek Suara)'
    }
  } satisfies Record<VoicePreviewPreset, MediaAssetEntry>,

  welcomeHero: {
    src: '',
    alt: 'Ilustrasi sambutan Studio Animasi AI Kelas Qiza'
  } satisfies MediaAssetEntry,

  emptyGallery: {
    src: '',
    alt: 'Ilustrasi galeri karya masih kosong'
  } satisfies MediaAssetEntry
} as const;
