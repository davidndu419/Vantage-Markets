import { useState } from 'react';
import { audienceLabels, type Audience, type AudienceUser } from '../../services/promotionService';

interface Props {
  users: AudienceUser[];
  mode: Audience;
  ids: string[];
  onMode: (mode: Audience) => void;
  onSelect: (ids: string[]) => void;
}
export function PromotionAudience({ users, mode, ids, onMode, onSelect }: Props) {
  const [search, setSearch] = useState('');
  const selected = new Set(ids);
  const byId = new Map(users.map(user => [user.uid, user]));
  const term = search.trim().toLowerCase();
  const matches = users.filter(user => [user.name, user.email, user.uid].some(value => value.toLowerCase().includes(term)));
  const field = 'block w-full mt-1 bg-bgMain border border-borderCustom rounded-btn px-3 py-2';
  const remove = (uid: string) => onSelect(ids.filter(id => id !== uid));
  return <fieldset className="space-y-3 rounded-card border border-borderCustom p-4">
    <legend className="px-1 font-bold">Target Audience</legend>
    <label>Audience<select className={field} value={mode} onChange={e => onMode(e.target.value as Audience)}>
      {Object.entries(audienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {mode !== 'all' && <>
      <label className="block">Search users<input className={field} type="search" value={search} placeholder="Name, email or user ID" onChange={e => setSearch(e.target.value)} /></label>
      <div className="max-h-52 overflow-y-auto divide-y divide-borderCustom">
        {matches.length ? matches.map(({ uid, name, email }) => <label key={uid} className="flex items-center gap-3 py-2">
          <input type="checkbox" checked={selected.has(uid)} onChange={e => e.target.checked ? onSelect([...ids, uid]) : remove(uid)} />
          <span className="min-w-0 break-words">{name || uid}<small className="block text-textSecondary">{email || uid}</small></span>
        </label>) : <p className="py-2 text-textSecondary">No matching users.</p>}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{ids.length} {mode === 'exclude' ? 'excluded' : 'selected'}</strong>
        {!!ids.length && <button type="button" className="text-goldAccent" onClick={() => onSelect([])}>Clear all</button>}
      </div>
      <ul className="max-h-44 overflow-y-auto space-y-2">{ids.map(uid => {
        const user = byId.get(uid);
        return <li key={uid} className="flex justify-between gap-2">
          <span className="min-w-0 break-words">{user?.name || uid}<small className="block text-textSecondary">{user?.email || uid}</small></span>
          <button type="button" className="text-goldAccent" aria-label={'Remove ' + (user?.email || uid)} onClick={() => remove(uid)}>Remove</button>
        </li>;
      })}</ul>
    </>}
  </fieldset>;
}
