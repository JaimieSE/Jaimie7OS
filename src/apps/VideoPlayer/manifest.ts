import type { AppManifest } from '../../core/applications/types';
import { VideoPlayer } from './VideoPlayer';

export const videoPlayerManifest: AppManifest = {
  id: 'video-player',
  name: 'Video Player',
  version: '0.1.0',
  icon: 'video',
  description: 'Plays MP4 video files.',
  component: VideoPlayer,
  window: { width: 480, height: 360, minWidth: 240, minHeight: 180, resizable: true },
  title: (data) => (typeof data.title === 'string' ? data.title : 'Video Player'),
  fileTypes: ['mp4'],
};
