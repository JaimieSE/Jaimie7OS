import { isValidName } from '../core/filesystem/path';
import data from './profile.json';

/**
 * The words and links the Welcome window shows, from src/portfolio/profile.json
 * (written by tools/import-portfolio.mjs). Bundled with the build, but still
 * checked here: only https: and mailto: links are ever rendered.
 */
export interface ProfileLink { label: string; url: string }
export interface Statistic { value: string; label: string; detail: string }
/** A project card. `folder`, `cover` and `video` are names in Portfolio/Projects; '' means none. */
export interface Project { name: string; folder: string; blurb: string; meta: string; cover: string; video: string }
export const MAX_PROJECTS = 12;
export interface Profile {
  name: string;
  eyebrow: string;
  headline: string;
  summary: string;
  lookingFor: string;
  roles: string[];
  statistics: Statistic[];
  /** Relative to the site's base URL. */
  photo: string;
  links: ProfileLink[];
  simpleView: ProfileLink | null;
  papers: ProfileLink[];
  /** The featured project first. */
  projects: Project[];
}

/** The URL, normalised, if it is https: (no user name or password) or a plain mailto: address; otherwise null. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2000) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol === 'https:') return url.hostname && !url.username && !url.password ? url.href : null;
  if (url.protocol === 'mailto:') return /^[^@\s/?#]+@[^@\s/?#]+$/.test(url.pathname) && !url.search ? url.href : null;
  return null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 600) => (typeof v === 'string' ? v.slice(0, max) : '');

function link(value: unknown): ProfileLink | null {
  if (!isRecord(value)) return null;
  const url = safeUrl(value.url);
  const label = text(value.label, 80);
  return url && label ? { label, url } : null;
}

const links = (value: unknown) => (Array.isArray(value) ? value.map(link).filter((l): l is ProfileLink => l !== null) : []);

/** A same-origin path made only of safe characters, or '' (no photo). */
function assetPath(value: unknown): string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/.test(value) ? value : '';
}

/** A file or folder name, or '' if it isn't a valid one. */
const fileName = (v: unknown) => (typeof v === 'string' && v.length <= 120 && isValidName(v) && v.trim() === v ? v : '');

function project(value: unknown): Project | null {
  if (!isRecord(value)) return null;
  const name = text(value.name, 80).trim();
  const folder = fileName(value.folder);
  if (!name || !folder) return null;
  return { name, folder, blurb: text(value.blurb, 300), meta: text(value.meta, 160), cover: fileName(value.cover), video: fileName(value.video) };
}

export function parseProfile(value: unknown): Profile {
  const v = isRecord(value) ? value : {};
  return {
    name: text(v.name, 80),
    eyebrow: text(v.eyebrow, 120),
    headline: text(v.headline, 200),
    summary: text(v.summary, 1000),
    lookingFor: text(v.lookingFor, 600),
    roles: Array.isArray(v.roles) ? v.roles.map((r) => text(r, 80)).filter(Boolean).slice(0, 8) : [],
    statistics: Array.isArray(v.statistics)
      ? v.statistics.filter(isRecord).map((s) => ({ value: text(s.value, 20), label: text(s.label, 80), detail: text(s.detail, 200) })).filter((s) => s.value && s.label).slice(0, 8)
      : [],
    photo: assetPath(v.photo),
    links: links(v.links),
    simpleView: link(v.simpleView),
    papers: links(v.papers),
    projects: Array.isArray(v.projects) ? v.projects.map(project).filter((p): p is Project => p !== null).slice(0, MAX_PROJECTS) : [],
  };
}

export const PROFILE: Profile = parseProfile(data);
