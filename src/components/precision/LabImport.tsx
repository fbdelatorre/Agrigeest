import {labCodeKey,labSampleIndex,labUnitGroup,dimensionlessLabParameter} from '../../lib/labImportReview';
import Input from '../ui/Input';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Area } from '../../types';
import { listLabResults, precisionClient, type LabResult } from '../../lib/precisionData';
import { labNumber,knownLabUnit, readLabWorkbook, standardLabParameters, type LabRow } from '../../lib/precisionSpreadsheet';
import { supabase } from '../../lib/supabase';
import { sampleTypes, type Sample } from '../../lib/precisionTypes';
import Button from '../ui/Button';
import Select from '../ui/Select';

function key(row: { parameter: string; value: number | null; unit: string; method: string; material: string }, sample: string) {
  return JSON.stringify([sample, row.parameter, row.value, row.unit, row.method, row.material]);
}

export default function LabImport({ samples, areas, online, onImported }: {
  samples: Sample[]; areas: Area[]; online: boolean; onImported: () => void;
}) {
  const [file, setFile] = useState<{ name: string; base64: string; rows: LabRow[] } | null>(null);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [existing, setExisting] = useState<LabResult[]>([]);
  const [checking, setChecking] = useState(false);
  const [page, setPage] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [suggested, setSuggested] = useState<Record<string, string>>({});
  const [unitOverrides,setUnitOverrides]=useState<Record<string,string>>({});
  const [confirmedUnits,setConfirmedUnits]=useState<Set<string>>(new Set());
  const job = useRef(0);
  const {unique:codes,ambiguous:ambiguousCodes}=useMemo(()=>labSampleIndex(samples),[samples]);
  const ids = useMemo(() => new Map(samples.map(sample => [sample.id, sample])), [samples]);
  const sampleOptions = useMemo(() => [{ value: '', label: 'Selecione uma amostra' }, ...samples.map(sample => ({
    value: sample.id, label: [sample.label||sample.lab_code||sample.code,areas.find(area=>area.id===sample.area_id)?.name,new Date(sample.collected_at).toLocaleDateString('pt-BR'),sample.laboratory].filter(Boolean).join(' · '), searchText: [sample.code, sample.lab_code, areas.find(area => area.id === sample.area_id)?.name].filter(Boolean).join(' '),
  }))], [areas, samples]);
  const review = useMemo(() => {
    const seen = new Set(existing.map(result => key(result, result.sample_id)));
    const previousMethods = new Set(existing.map(result => [result.sample_id, result.parameter, result.unit, result.method].join('|')));
    const previousParameters = new Set(existing.map(result => [result.sample_id, result.parameter].join('|')));
    return (file?.rows ?? []).map((original, index) => {
      const unitGroup=labUnitGroup(original);
      const row={...original,parameter:overrides[original.parameter]?.trim()||original.parameter,unit:unitOverrides[unitGroup]?.trim()??original.unit};
      const unitReady=row.unit.length<=100&&((!!row.unit.trim()&&(knownLabUnit(row.unit)||confirmedUnits.has(unitGroup)))||(!row.unit.trim()&&dimensionlessLabParameter(row.parameter)));
      const code = labCodeKey(row.reported_code);
      const match = manual[code] ? ids.get(manual[code]) : codes.get(code);
      const numericValid=row.value!==null&&!!row.parameter&&row.parameter.length<=150&&row.original_value.length<=200;
      const valid=numericValid&&unitReady;
      const signature = match && valid ? key(row, match.id) : '';
      const duplicate = !!signature && seen.has(signature);
      if (signature && !excluded.has(index)) seen.add(signature);
      const differs = match && previousParameters.has([match.id, row.parameter].join('|')) &&
        !previousMethods.has([match.id, row.parameter, row.unit, row.method].join('|'));
      return {row,original,index,code,match,valid,numericValid,unitReady,unitGroup,duplicate,differs,skipped:excluded.has(index)};
    });
  }, [codes, excluded, existing, file, ids, manual, overrides,unitOverrides,confirmedUnits]);
  const selection = useMemo(() => [...new Set((file?.rows ?? []).flatMap(row => {
    const code = row.reported_code.trim().toUpperCase();
    const id = manual[code] || codes.get(code)?.id;
    return id ? [id] : [];
  }))], [codes, file, manual]);

  useEffect(() => {
    setExisting([]);
    if (!online || !selection.length) { setChecking(false); return; }
    const abort = new AbortController();
    setChecking(true);
    void listLabResults(selection, abort.signal).then(results => {
      if (!abort.signal.aborted) setExisting(results);
    }).catch(() => { if (!abort.signal.aborted) setMessage('Não foi possível verificar os resultados já salvos. O servidor ainda verifica duplicatas ao importar.'); })
      .finally(() => { if (!abort.signal.aborted) setChecking(false); });
    return () => abort.abort();
  }, [online, selection]);
  const ready = review.filter(item => !item.skipped && !item.duplicate && item.valid && item.match);
  const incomplete = review.filter(item => !item.skipped && (!item.valid || !item.match)).length;

  async function load(chosen?: File) {
    const task = ++job.current;
    setFile(null); setManual({}); setOverrides({}); setSuggested({}); setUnitOverrides({});setConfirmedUnits(new Set());setExcluded(new Set()); setPage(0); setMessage('');
    if (!chosen) { setBusy(false); return; }
    setBusy(true);
    try {
      const loaded = await readLabWorkbook(chosen);
      if (task === job.current) setFile({ name: chosen.name, base64: loaded.original, rows: loaded.rows });
    } catch (error) {
      if (task === job.current) setMessage(error instanceof Error ? error.message : 'Falha ao ler o laudo.');
    } finally { if (task === job.current) setBusy(false); }
  }

  async function requestSuggestions() {
    const labels = [...new Set(file?.rows.map(row => row.parameter).filter(label => !standardLabParameters.includes(label) && label.length <= 120))].slice(0, 40);
    if (!labels.length || busy) { setMessage('Os parâmetros reconhecidos já têm nomenclatura padronizada.'); return; }
    setBusy(true); setMessage('');
    try {
      const { data, error } = await supabase.functions.invoke<{ suggestions: { index: number; parameter: string }[] }>('precision-lab-assist', { body: { labels } });
      if (error || !data) throw error ?? new Error('No suggestions');
      setSuggested(Object.fromEntries(data.suggestions.filter(item => labels[item.index] && standardLabParameters.includes(item.parameter))
        .map(item => [labels[item.index], item.parameter])));
      setMessage(data.suggestions.length ? 'Confira e aceite as sugestões desejadas.' : 'A IA não encontrou sugestões seguras para estes parâmetros.');
    } catch {
      setMessage('Assistência por IA indisponível. A revisão manual e a importação continuam disponíveis.');
    } finally { setBusy(false); }
  }

  async function confirm() {
    if (!file || busy || checking || incomplete || !ready.length || !online) return;
    setBusy(true); setMessage('');
    try {
      const { data, error } = await precisionClient.rpc('import_precision_lab', {
        p_filename: file.name, p_file: file.base64,
        p_results: ready.map(({ row, original, match, code }) => ({
          ...row, original_parameter: original.original_parameter ?? original.parameter, sample_id: match!.id, manually_matched: !!manual[code],
        })),
      });
      if (error) throw error;
      setMessage(data.saved ? `${data.saved} resultados guardados nos talhões das amostras.` : 'Os resultados deste arquivo já estão registrados.');
      setFile(null);
      onImported();
    } catch {
      setMessage('O servidor recusou a importação. Confira a conexão e os vínculos das amostras. O arquivo permanece disponível para nova tentativa nesta tela.');
    } finally { setBusy(false); }
  }

  return <section className="precision-panel space-y-5">
    <div className="precision-workflow" aria-label="Etapas da importação"><span>1 · Escolher arquivo</span><span>2 · Conferir amostras e unidades</span><span>3 · Confirmar importação</span></div>
    <p className="precision-description">Excel ou CSV de diferentes laboratórios. A leitura é automática; revise os vínculos e as unidades antes de salvar. Os resultados ficam no talhão da coleta e o arquivo original é preservado.</p>
    <label className="block rounded-xl border border-dashed border-brand-200 bg-brand-50 p-5 text-sm font-medium">Escolher laudo Excel ou CSV
      <input type="file" accept=".xls,.xlsx,.csv" className="mt-1 block max-w-full text-sm" disabled={busy}
        onChange={event => { const chosen = event.target.files?.[0]; event.target.value = ''; void load(chosen); }} />
    </label>
    {!online && <p role="status" className="text-sm">Conecte-se para confirmar e guardar o laudo na fazenda.</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    <datalist id="precision-lab-units">{['%','mg/dm³','cmolc/dm³','mmolc/dm³','g/kg','mg/kg','ppm','ovos/100cm³','adimensional'].map(unit=><option key={unit} value={unit}/>)}</datalist>
    {file && <>
      <details className="precision-options"><summary>Ajuda opcional com nomes de parâmetros</summary><Button variant="outline" size="sm" disabled={!online || busy} onClick={()=>void requestSuggestions()}>Sugerir nomes com IA</Button>
      <p className="text-xs text-gray-600">A consulta envia somente os nomes dos parâmetros ao provedor configurado, sem códigos de amostra, valores ou arquivo. A IA não decide o talhão, a coleta, o valor ou a unidade.</p></details>
      <p className="text-sm">{file.name} · {ready.length} prontos · {incomplete} para conferir{checking ? ' · verificando histórico…' : ''}</p>
      <div className="overflow-x-auto">
        <table className="precision-import-table w-full min-w-[790px] text-left text-sm">
          <thead><tr>{['Amostra e talhão', 'Parâmetro', 'Resultado original', 'Unidade e método', 'Conferência'].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
          <tbody>{review.slice(page * 25, (page + 1) * 25).map(({ row, original, index, code, match, numericValid,unitReady,unitGroup, duplicate, differs, skipped }) =>
            <tr className="border-t align-top" key={index}>
              <td className="p-2" data-label="Amostra e talhão">
                <span className="break-all">{row.reported_code}</span><br />
                {match && <span>{areas.find(area => area.id === match.area_id)?.name} · {sampleTypes[match.sample_type]}</span>}
                {!codes.has(code) && !skipped && <Select aria-label={`Vincular ${row.reported_code}`} value={manual[code] ?? ''}
                  options={sampleOptions} onChange={event => setManual(current => ({ ...current, [code]: event.target.value }))} />}
              </td>
              <td className="p-2" data-label="Parâmetro">
                <input className="w-full rounded border px-1 py-1" aria-label={'Parâmetro da linha ' + (index + 1)}
                  value={overrides[original.parameter] ?? row.parameter} maxLength={150} onChange={event => setOverrides(previous => ({ ...previous, [original.parameter]: event.target.value }))} />
                {suggested[original.parameter] && suggested[original.parameter] !== row.parameter && <button type="button" className="mt-1 block text-brand-700 underline"
                  onClick={() => setOverrides(previous => ({ ...previous, [original.parameter]: suggested[original.parameter] }))}>Aceitar {suggested[original.parameter]}</button>}
                <small>{row.source}</small>
              </td>
              <td className="p-2" data-label="Resultado original">{row.original_value || '—'}{row.value!==null&&row.value!==labNumber(row.original_value.replace(/%$/,''))&&<small className="mt-1 block text-brand-700">Valor numérico a importar: {row.value.toLocaleString('pt-BR',{maximumFractionDigits:12})}</small>}</td>
              <td className="p-2" data-label="Unidade e método"><Input aria-label={'Unidade da linha '+(index+1)} value={unitOverrides[unitGroup]??original.unit} maxLength={100} list="precision-lab-units" placeholder={dimensionlessLabParameter(row.parameter)?'Sem unidade (pH)':'Informe a unidade do laudo'} onChange={event=>{setUnitOverrides(previous=>({...previous,[unitGroup]:event.target.value}));setConfirmedUnits(previous=>{const next=new Set(previous);next.delete(unitGroup);return next;});}}/>
                {!unitReady&&<span className="text-xs text-amber-700">Confira a unidade no laudo. Os valores não são convertidos.</span>}
                {!!row.unit&&!knownLabUnit(row.unit)&&<label className="mt-2 block text-xs"><input type="checkbox" className="mr-1" checked={confirmedUnits.has(unitGroup)} onChange={event=>{const checked=event.target.checked;setConfirmedUnits(previous=>{const next=new Set(previous);if(checked)next.add(unitGroup);else next.delete(unitGroup);return next;});}}/>Conferi esta unidade no laudo</label>}
                {row.method && <><br />{row.method}</>}{row.material && <><br />{row.material}</>}</td>
              <td className="p-2" data-label="Conferência">
                <span className={!match||!numericValid||!unitReady?'text-amber-700':'text-brand-700'}>{duplicate ? 'Já registrado ou repetido no arquivo' : !match ? ambiguousCodes.has(code)?'Código repetido: escolha a coleta correta':'Amostra sem correspondência'
                  : !numericValid ? 'Resultado inválido ou não numérico' : !unitReady?'Unidade precisa de conferência':differs ? 'Unidade ou método difere do histórico'
                    : manual[code] ? 'Vínculo manual' : 'Código localizado'}</span>
                <label className="mt-1 block"><input type="checkbox" className="mr-1" checked={skipped} onChange={event => {
                  const skip = event.target.checked;
                  setExcluded(current => { const next = new Set(current); if (skip) next.add(index); else next.delete(index); return next; });
                }} /> Ignorar linha</label>
              </td>
            </tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
        <Button variant="outline" size="sm" disabled={(page + 1) * 25 >= review.length} onClick={() => setPage(page + 1)}>Próxima</Button>
        <Button disabled={!online || busy || checking || !!incomplete || !ready.length} onClick={() => void confirm()}>Confirmar importação</Button>
      </div>
    </>}
  </section>;
}
