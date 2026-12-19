import type { Firestore, DocumentData } from 'firebase-admin/firestore';
import { FieldPath } from 'firebase-admin/firestore';

function eligible(data: DocumentData, uid: string) {
  if (!('audience' in data) && !('userIds' in data)) return true;
  if (!Array.isArray(data.userIds) || !data.userIds.every(id => typeof id === 'string' && id.length > 0)) return false;
  switch (data.audience) {
    case 'all': return data.userIds.length === 0;
    case 'include': return data.userIds.includes(uid);
    case 'exclude': return !data.userIds.includes(uid);
    default: return false;
  }
}

export async function getPromotionFeed(db: Firestore, uid: string, after: string | null) {
  // Banners can individually reach 240 KB. Bound both database batches and HTTP responses.
  const pageSize = 12;
  const base = db.collection('promotions').where('active', '==', true).orderBy(FieldPath.documentId()).limit(pageSize);
  const items = [];
  let cursor = after;
  for (;;) {
    const batch = await (cursor ? base.startAfter(cursor) : base).get();
    for (const doc of batch.docs) {
      const data = doc.data();
      if (!eligible(data, uid)) continue;
      const { title, summary, description, image, ctaLabel, ctaUrl, priority } = data;
      items.push({ id: doc.id, title, summary, description, image, ctaLabel, ctaUrl, priority });
      if (items.length === pageSize) return { items, next: doc.id };
    }
    if (batch.size < pageSize) return { items, next: null };
    cursor = batch.docs[batch.size - 1].id;
  }
}
