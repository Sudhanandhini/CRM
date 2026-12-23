import { useId, useState } from 'react';
import { CalendarPlus, Check, History } from 'lucide-react';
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
  const formId = useId();
  const [followUp, setFollowUp] = useState(false);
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
  const scheduling = stage !== 'Closed' && followUp;
  const changes = history.filter(a => a.type === 'stage');
  const error = !scheduling || !end ? '' : !start ? 'Select a follow-up date first.' : end <= start ? 'The end must be after the start.' : '';
  const valid = config.stages.some(s => s.name === stage) && (!options.length || options.includes(subStage)) && (!scheduling || !!start) && !error && remark.trim();
  return <Modal centered open title="Change Stage" onClose={() => !busy && close()} footer={<>
    <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
    <Button type="submit" form={formId} loading={busy} disabled={!valid}>
      {!busy && <Check size={16} />}Save changes
    </Button>
  </>}>
    <div className="grid md:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <form id={formId} className="min-w-0 space-y-4 p-4 sm:p-6" onSubmit={e => {
          e.preventDefault();
          if (busy || !valid) return;
          save({
            stage, subStage: options.length ? subStage : 'NA', remark: remark.trim(),
            ...(manager && owner && owner !== lead.owner?._id ? { owner } : {}),
            ...(scheduling && start ? { followUpAt: start, followUpEndAt: end, timeZone, followUpTitle: title.trim() || 'Call back' } : {}),
          });
        }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <ProfileSelect required label="Lead Stage" value={stage} options={config.stages.map(s => s.name)} onChange={value => {
            setStage(value);
            setSubStage(config.stages.find(s => s.name === value)?.subStages[0] || 'NA');
          }}/>
          <ProfileSelect required label="Lead Sub Stage" value={options.length ? subStage : 'NA'} disabled={!options.length} options={options} onChange={setSubStage}/>
        </div>
        <ProfileSelect label="Lead Owner" disabled={!manager} placeholder="Unassigned" required={!!lead.owner}
          value={ownerChoices.find(o => o.id === owner)?.label || ''} options={ownerChoices.map(o => o.label)}
          onChange={label => setOwner(ownerChoices.find(o => o.label === label)?.id || '')}/>
        <Field label={<span className="text-sm text-ink">Remark <span className="text-red-600">*</span></span>}
          hint={<span className="flex justify-between text-slate-500"><span>Saved in Notes</span><span>{remark.length}/1024</span></span>}>
          <Textarea aria-label="Remark" required rows={3} maxLength={1024} value={remark} onChange={e => setRemark(e.target.value)} placeholder="Why are you changing the stage?"/>
        </Field>
        {stage !== 'Closed' && <section className="rounded-xl border border-primary-100 bg-slate-50">
          <button type="button" aria-expanded={followUp} onClick={() => setFollowUp(!followUp)}
            className="flex w-full items-center gap-2 rounded-xl p-3 text-sm font-medium text-primary hover:bg-primary-50">
            <CalendarPlus size={18}/> Schedule a follow-up
            <span aria-hidden className={`ml-auto flex h-5 w-9 items-center rounded-full p-0.5 ${followUp ? 'bg-teal-600' : 'bg-slate-300'}`}>
              <span className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${followUp ? 'translate-x-4' : ''}`}/>
            </span>
          </button>
          {scheduling && <div className="space-y-3 px-3 pb-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start *" className="min-w-0"><Input required aria-label="Follow-up Date" type="datetime-local" value={start} onChange={e => setStart(e.target.value)}/></Field>
              <Field label="End (optional)" className="min-w-0"><Input aria-label="Follow-up End Date" type="datetime-local" min={start || undefined} value={end} onChange={e => setEnd(e.target.value)}/></Field>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <ProfileSelect label="Time Zone" required value={zoneLabel(timeZone)} options={zones.map(zoneLabel)}
              onChange={value => setZone(value === zoneLabel(india) ? india : value)}/>
            <Field label="Follow-up for"><Input value={title} onChange={e => setTitle(e.target.value)}/></Field>
          </div>}
        </section>}
      </form>
      <aside className="min-w-0 border-t border-primary-100 bg-slate-50 md:relative md:border-l md:border-t-0">
        <div className="space-y-5 p-4 sm:p-5 md:absolute md:inset-0 md:overflow-y-auto">
          <div className="rounded-xl bg-gradient-to-br from-primary to-primary-500 p-4 text-white">
            <p className="font-semibold [overflow-wrap:anywhere]">{lead.name}</p>
            {lead.leadNo && <p className="mt-0.5 text-xs tracking-wide text-sand-100">{lead.leadNo}</p>}
            <p className="mt-3 border-t border-white/20 pt-3 text-xs text-primary-100">Current stage</p>
            <p className="mt-1 text-sm font-medium">{lead.stage}{lead.subStage && lead.subStage !== 'NA' && ' · ' + lead.subStage}</p>
          </div>
          <section>
            <h3 className="flex items-center gap-2 font-sans text-sm font-semibold"><History size={16}/>Stage history
              <span className="ml-auto rounded-full bg-primary-50 px-2 py-0.5 text-xs">{changes.length}</span>
            </h3>
            <TimelineList compact acts={changes} lead={lead} empty="No previous stage changes"/>
          </section>
        </div>
      </aside>
    </div>
  </Modal>;
}
