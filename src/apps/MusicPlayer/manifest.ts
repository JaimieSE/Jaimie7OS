import type { AppManifest } from '../../core/applications/types';
import { MusicPlayer } from './MusicPlayer';

export const musicPlayerManifest: AppManifest = {
  id: 'music-player',
  name: 'Music Player',
  version: '0.1.0',
  icon: 'music',
  description: 'Plays MP3, WAV, Ogg and FLAC audio files.',
  component: MusicPlayer,
  window: { width: 300, height: 160, minWidth: 260, minHeight: 140, resizable: false },
  fileTypes: ['mp3', 'wav', 'ogg', 'flac'],
};
