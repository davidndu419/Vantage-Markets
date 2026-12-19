import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { PromotionDetails, PromotionSummary } from '../../components/PromotionDetails';
import { usePromotions } from '../../hooks/usePromotions';
import { audienceLabels, emptyPromotion, preparePromotion, readBanner, removePromotion, savePromotion, setPromotionActive, watchAdminPromotions, type Promotion, type PromotionDraft } from '../../services/promotionService';
import { PromotionAudience } from './PromotionAudience';
import { watchAudienceUsers, type AudienceUser } from '../../services/promotionService';

const failure = (error: unknown) => error instanceof Error ? error.message : 'The operation failed. Please try again.';

export function AdminPromotionsPage() {
  const { items, error, retry, loading } = usePromotions(watchAdminPromotions);
  const directory = usePromotions(watchAudienceUsers);
  const knownIds = new Set(directory.items.map(user => user.uid));
  function targetCount(promotion: Promotion) {
    if (directory.loading || directory.error) return '—';
    const selected = promotion.userIds.filter(uid => knownIds.has(uid)).length;
    if (promotion.audience === 'include') return selected;
    return promotion.audience === 'exclude' ? knownIds.size - selected : knownIds.size;
  }
  const [editing, setEditing] = useState<Promotion | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function change(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await action(); } catch (err) { setMessage(failure(err)); } finally { setBusy(false); }
  }
  return <section className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Promotions &amp; Announcements</h1>
      {!editing && <Button disabled={busy} onClick={() => setEditing('new')}>New promotion</Button>}
    </header>
    {directory.loading && <p role="status">Loading user directory…</p>}
    {directory.error && <p role="alert">Unable to load the user directory. <button className="underline" onClick={directory.retry}>Retry</button></p>}
    {editing && <PromotionEditor users={directory.items} initial={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />}
    {message && <p role="alert" className="text-danger">{message}</p>}
    {loading ? <p role="status">Loading promotions…</p> : error ? <p role="alert">Unable to load promotions. <button className="underline" onClick={retry}>Retry</button></p> :
      !items.length ? <Card className="p-5 text-textSecondary">No promotions yet.</Card> :
      items.map(item => <Card key={item.id} className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 className="font-bold break-words min-w-0">{item.title}</h2>
          <span className={item.active ? 'text-success' : 'text-textSecondary'}>{item.active ? 'Active' : 'Inactive'}</span></div>
        <p className="text-sm break-words text-textSecondary">{item.summary}</p>
        <p className="text-sm">{audienceLabels[item.audience]} · Targeted users: {targetCount(item)}</p>
        <p className="text-xs text-textSecondary">Priority {item.priority} · Created {item.createdAt?.toDate().toLocaleString() ?? 'just now'} · Updated {item.updatedAt?.toDate().toLocaleString() ?? 'just now'}</p>
        <fieldset disabled={busy || !!editing} className="flex flex-wrap gap-2 disabled:opacity-50">
          <Button size="sm" variant="secondary" onClick={() => setEditing(item)}>Edit</Button>
          <Button size="sm" variant="secondary" onClick={() => {
            if (!item.active && item.audience === 'include' && !item.userIds.length) {
              setMessage('Edit the audience and select at least one user before activating.'); return;
            }
            void change(() => setPromotionActive(item.id, !item.active));
          }}>{item.active ? 'Deactivate' : 'Activate'}</Button>
          <Button size="sm" variant="danger" onClick={() => { if (window.confirm('Delete “' + item.title + '”?')) void change(() => removePromotion(item.id)); }}>Delete</Button>
        </fieldset>
      </Card>)}
  </section>;
}

function PromotionEditor({ initial, users, close }: { initial?: Promotion; users: AudienceUser[]; close: () => void }) {
  const [draft, setDraft] = useState<PromotionDraft>(initial ?? emptyPromotion);
  const [preview, setPreview] = useState<PromotionDraft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  useEffect(() => { titleInput.current?.focus(); }, []);
  const field = 'mt-1 block w-full rounded-btn border border-borderCustom bg-bgMain px-3 py-2 text-textPrimary';
  function update<K extends keyof PromotionDraft>(name: K, value: PromotionDraft[K]) {
    setDraft(old => ({ ...old, [name]: value }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await savePromotion(initial?.id, draft); close(); }
    catch (err) { setError(failure(err)); } finally { setBusy(false); }
  }
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true); setError('');
    try { update('image', await readBanner(file)); } catch (err) { setError(failure(err)); } finally { setBusy(false); }
  }
  return <Card className="p-5"><form onSubmit={submit}>
    <fieldset disabled={busy} className="grid gap-4 text-sm">
      <legend className="mb-4 text-lg font-bold">{initial ? 'Edit promotion' : 'New promotion'}</legend>
      <label>Title<input ref={titleInput} className={field} required maxLength={100} value={draft.title} onChange={e => update('title', e.target.value)} /></label>
      <label>Short description<textarea className={field} required maxLength={180} value={draft.summary} onChange={e => update('summary', e.target.value)} /></label>
      <label>Full description<textarea className={field} rows={5} required maxLength={6000} value={draft.description} onChange={e => update('description', e.target.value)} /></label>
      <label>Banner (optional, up to 4 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className={field} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {draft.image && <div className="flex items-center gap-3"><img alt="Selected banner" src={draft.image} className="w-24 rounded-btn" /><Button type="button" variant="ghost" onClick={() => update('image', '')}>Remove banner</Button></div>}
      <PromotionAudience users={users} mode={draft.audience} ids={draft.userIds}
        onMode={mode => update('audience', mode)} onSelect={ids => update('userIds', ids)} />
      <div className="grid sm:grid-cols-2 gap-4">
        <label>Button label (optional)<input className={field} maxLength={48} value={draft.ctaLabel} onChange={e => update('ctaLabel', e.target.value)} /></label>
        <label>Destination URL<input type="url" placeholder="https://" className={field} maxLength={2048} value={draft.ctaUrl} onChange={e => update('ctaUrl', e.target.value)} /></label>
        <label>Display priority (lowest first)<input type="number" required min={0} max={9999} className={field} value={Number.isNaN(draft.priority) ? '' : draft.priority} onChange={e => update('priority', e.target.valueAsNumber)} /></label>
        <label>Status<select className={field} value={draft.active ? 'active' : 'inactive'} onChange={e => update('active', e.target.value === 'active')}><option value="inactive">Inactive</option><option value="active">Active</option></select></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">{draft.active ? 'Publish changes' : 'Save inactive promotion'}</Button>
        <Button type="button" variant="secondary" onClick={() => { try { setPreview(preparePromotion(draft)); setError(''); } catch (err) { setError(failure(err)); } }}>Preview</Button>
        <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
      </div>
      {draft.title && <div className="max-w-sm rounded-card border border-goldAccent/40 bg-surface p-3" aria-label="Notification preview"><PromotionSummary promotion={draft} /></div>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </fieldset>
  </form>{preview && <PromotionDetails promotion={preview} onClose={() => setPreview(null)} />}</Card>;
}
