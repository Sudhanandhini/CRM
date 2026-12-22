import { useState } from 'react';
import ProfileSelect from '../../components/ProfileSelect';
import { Button, Field, Input, Modal, Textarea } from '../../components/ui';
import type { LeadConfig } from './shared';
import { TimelineList } from './leadTimeline';

const india = 'Asia/Kolkata';
const zones = [india, 'UTC', ...(Intl.supportedValuesOf?.('timeZone') || []).filter(z => ![india, 'Asia/Calcutta', 'UTC'].includes(z))];
const zoneLabel = (zone: string) => zone === india ? '(GMT +05:30) India Standard Time (Asia/Kolkata)' : zone;

interface Props {
  lead: any;
  config: LeadConfig;
  manager: boolean;
  history: any[];
  busy: boolean;
  close: () => void;
  save: (payload: Record<string, string>) => void;
}

export default function StageDrawer({ lead, config, manager, history, busy, close, save }: Props) {
  const [stage, setStage] = useState<string>(lead.stage);
  const [subStage, setSubStage] = useState<string>(lead.subStage || '');
  const [owner, setOwner] = useState<string>(lead.owner?._id || '');
  const [timeZone, setZone] = useState(india);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [title, setTitle] = useState('Call back');
  const [remark, setRemark] = useState('');
  const options = config.stages.find(s => s.name === stage)?.subStages || [];
  const owners = config.owners.filter(o => o.user).map(o => o.user);
  if (lead.owner && !owners.some(o => o._id === lead.owner._id)) owners.unshift(lead.owner);
  const ownerChoices = owners.map(o => ({ id: o._id, label: o.email ? o.name + ' (' + o.email + ')' : o.name }));
  const scheduling = stage !== 'Closed';
  const error = !scheduling || !end ? '' : !start ? 'Select a follow-up date first.' : end <= start ? 'The end must be after the start.' : '';
  const valid = config.stages.some(s => s.name === stage) && (!options.length || options.includes(subStage)) && !error && remark.trim();
  return <Modal drawer open title="Change Stage" onClose={() => !busy && close()}>
    <form className="space-y-4" onSubmit={e => {
      e.preventDefault();
      if (busy || !valid) return;
      save({
        stage, subStage: options.length ? subStage : 'NA', remark: remark.trim(),
        ...(manager && owner && owner !== lead.owner?._id ? { owner } : {}),
        ...(scheduling && start ? { followUpAt: start, followUpEndAt: end, timeZone, followUpTitle: title.trim() || 'Call back' } : {}),
      });
    }}>
      <ProfileSelect required label="Lead Stage" value={stage} options={config.stages.map(s => s.name)} onChange={value => {
        setStage(value);
        setSubStage(config.stages.find(s => s.name === value)?.subStages[0] || 'NA');
      }}/>
      <ProfileSelect required label="Lead Sub Stage" value={options.length ? subStage : 'NA'} disabled={!options.length} options={options} onChange={setSubStage}/>
      <ProfileSelect label="Lead Owner" disabled={!manager} placeholder="Unassigned" required={!!lead.owner}
        value={ownerChoices.find(o => o.id === owner)?.label || ''} options={ownerChoices.map(o => o.label)}
        onChange={label => setOwner(ownerChoices.find(o => o.label === label)?.id || '')}/>
      {scheduling && <>
        <ProfileSelect label="Time Zone" required value={zoneLabel(timeZone)} options={zones.map(zoneLabel)}
          onChange={value => setZone(value === zoneLabel(india) ? india : value)}/>
        <Field label="Follow-up Date"><Input aria-label="Follow-up Date" type="datetime-local" value={start} onChange={e => setStart(e.target.value)}/></Field>
        <Field label="Follow-up End Date"><Input aria-label="Follow-up End Date" type="datetime-local" min={start || undefined} value={end} onChange={e => setEnd(e.target.value)}/></Field>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {start && <Field label="Follow-up for"><Input value={title} onChange={e => setTitle(e.target.value)}/></Field>}
      </>}
      <Field label="Remark *" hint={remark.length + '/1024 characters. Saved in Notes.'}>
        <Textarea aria-label="Remark" required rows={3} maxLength={1024} value={remark} onChange={e => setRemark(e.target.value)} placeholder="Enter a remark"/>
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
        <Button type="submit" loading={busy} disabled={!valid}>Save</Button>
      </div>
    </form>
    <section className="mt-5 border-t border-primary-100 pt-4">
      <h3 className="mb-3 font-medium">Previous Activities</h3>
      <TimelineList acts={history.filter(a => a.type === 'stage')} lead={lead} empty="No previous stage changes"/>
    </section>
  </Modal>;
}
