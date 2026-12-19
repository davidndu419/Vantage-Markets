import { collection, doc, onSnapshot, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../firebase/config';

export const audienceLabels = {
  all: 'All Users',
  include: 'Selected Users Only',
  exclude: 'All Users Except Selected Users',
} as const;
export type Audience = keyof typeof audienceLabels;
export interface AudienceUser { uid: string; name: string; email: string }
export function watchAudienceUsers(receive: (items: AudienceUser[]) => void, fail: () => void) {
  return onSnapshot(collection(db, 'users'), snapshot => {
    receive(snapshot.docs.map(entry => {
      const { name, email } = entry.data();
      return { uid: entry.id, name: typeof name === 'string' ? name : '', email: typeof email === 'string' ? email : '' };
    }).sort((a, b) => a.name.localeCompare(b.name)));
  }, fail);
}
export interface PromotionContent {
  title: string;
  summary: string;
  description: string;
  image: string;
  ctaLabel: string;
  ctaUrl: string;
  priority: number;
}
export interface DashboardPromotion extends PromotionContent {
  id: string;
}
export interface PromotionDraft extends PromotionContent {
  active: boolean;
  audience: Audience;
  userIds: string[];
}
export interface Promotion extends PromotionDraft {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}
export const emptyPromotion: PromotionDraft = {
  audience: 'all', userIds: [],
  title: '', summary: '', description: '', image: '', ctaLabel: '', ctaUrl: '', priority: 0, active: false,
};
export function safeDestination(value: string) {
  try {
    const url = new URL(value);
    if (/^https:\/\//.test(value) && url.protocol === 'https:' && !url.username && !url.password && !/[\s\\]/.test(value)) return url.href;
  } catch { /* Invalid destination */ }
  return '';
}

export function preparePromotion(input: PromotionDraft): PromotionDraft {
  const { priority, active, image } = input;
  const title = input.title.trim(), summary = input.summary.trim(), description = input.description.trim();
  const ctaLabel = input.ctaLabel.trim(), ctaUrl = safeDestination(input.ctaUrl.trim());
  if (!title || !summary || !description || title.length > 100 || summary.length > 180 || description.length > 6000)
    throw new Error('Enter a title, short description and full description within the character limits.');
  if (Boolean(ctaLabel) !== Boolean(input.ctaUrl.trim()) || (input.ctaUrl.trim() && !ctaUrl) || ctaLabel.length > 48 || ctaUrl.length > 2048)
    throw new Error('Provide both a button label and a valid HTTPS destination, or leave both empty.');
  if (!Number.isInteger(priority) || priority < 0 || priority > 9999) throw new Error('Choose a whole-number priority between 0 and 9999.');
  const audience = input.audience;
  const userIds = audience === 'all' ? [] : [...new Set(input.userIds)];
  if (active && audience === 'include' && !userIds.length)
    throw new Error('Select at least one user before publishing.');
  return { title, summary, description, image, ctaLabel, ctaUrl, priority, active, audience, userIds };
}

export async function readBanner(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024)
    throw new Error('Choose a JPEG, PNG or WebP image up to 4 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 960 / bitmap.width, 640 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to process this image.');
    context.fillStyle = '#111827';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL('image/jpeg', 0.76);
    if (!image.startsWith('data:image/jpeg;base64,') || image.length > 240000) throw new Error('Choose a smaller image.');
    return image;
  } finally { bitmap.close(); }
}

const promotions = collection(db, 'promotions');
const revision = doc(db, 'promotionFeed', 'revision');
export function watchAdminPromotions(receive: (items: Promotion[]) => void, fail: () => void) {
  return onSnapshot(promotions, snapshot => {
    const items = snapshot.docs.map(entry => {
      const data = entry.data() as Promotion;
      return { ...data, id: entry.id, audience: data.audience ?? 'all', userIds: data.userIds ?? [] };
    });
    receive(items.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id)));
  }, fail);
}
export function watchDashboardPromotions(user: User, receive: (items: DashboardPromotion[]) => void, fail: () => void) {
  let request: AbortController | undefined;
  const unsubscribe = onSnapshot(revision, async () => {
    request?.abort();
    const current = new AbortController();
    request = current;
    try {
      const token = await user.getIdToken();
      const items: DashboardPromotion[] = [];
      let cursor: string | null = null;
      do {
        const url: string = '/api/promotions' + (cursor ? '?after=' + encodeURIComponent(cursor) : '');
        const response = await fetch(url, {
          headers: { Authorization: 'Bearer ' + token }, signal: current.signal, cache: 'no-store',
        });
        if (!response.ok) throw new Error('Unable to load promotions.');
        const page = await response.json();
        items.push(...page.items);
        cursor = page.next;
      } while (cursor);
      if (!current.signal.aborted) receive(items.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id)));
    } catch {
      if (!current.signal.aborted) fail();
    }
  }, () => { request?.abort(); fail(); });
  return () => { unsubscribe(); request?.abort(); };
}
function promotionBatch() {
  const batch = writeBatch(db);
  batch.set(revision, { updatedAt: serverTimestamp() });
  return batch;
}
export function savePromotion(id: string | undefined, input: PromotionDraft) {
  const data = { ...preparePromotion(input), updatedAt: serverTimestamp() };
  const batch = promotionBatch();
  if (id) batch.update(doc(promotions, id), data);
  else batch.set(doc(promotions), { ...data, createdAt: serverTimestamp() });
  return batch.commit();
}
export function setPromotionActive(id: string, active: boolean) {
  return promotionBatch().update(doc(promotions, id), { active, updatedAt: serverTimestamp() }).commit();
}
export function removePromotion(id: string) {
  return promotionBatch().delete(doc(promotions, id)).commit();
}
