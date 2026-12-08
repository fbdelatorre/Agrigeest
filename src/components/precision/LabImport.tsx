import {labCodeKey,labSampleIndex,labUnitGroup,labMatchKey,labDepthMismatch,dimensionlessLabParameter} from '../../lib/labImportReview';
import Input from '../ui/Input';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Area } from '../../types';
import { listLabResults, precisionClient, type LabResult } from '../../lib/precisionData';
import { labNumber,knownLabUnit, readLabWorkbook,parseLabSheet, standardLabParameters, type LabRow,type LabSheet,type LabMapping } from '../../lib/precisionSpreadsheet';
import LabMappingEditor from './LabMappingEditor';
import { supabase } from '../../lib/supabase';
import { sampleTypes, type Sample } from '../../lib/precisionTypes';
import Button from '../ui/Button';
import Select from '../ui/Select';

function key(row: { parameter: string; value: number | null; unit: string; method: string; material: string }, sample: string) {
  return JSON.stringify([sample, row.parameter, row.value, row.unit, row.method, row.material]);
}

export default function LabImport({ samples, areas,seasons=[], online, onImported }: {
  samples: Sample[]; areas: Area[];seasons?:{id:string;name:string}[]; online: boolean; onImported: () => void;
}) {
  const [file, setFile] = useState<{ name: string; base64: string; rows: LabRow[];sheets:LabSheet[];warnings:string[];id:number } | null>(null);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [existing, setExisting] = useState<LabResult[]>([]);
  const [checking, setChecking] = useState(false);
  const [historyKey,setHistoryKey]=useState(''),[historyAttempt,setHistoryAttempt]=useState(0),[confirmedMatches,setConfirmedMatches]=useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [suggested, setSuggested] = useState<Record<string, string>>({});
  const [unitOverrides,setUnitOverrides]=useState<Record<string,string>>({});
  const [methodOverrides,setMethodOverrides]=useState<Record<string,string>>({}),[materialOverrides,setMaterialOverrides]=useState<Record<string,string>>({});
  const [confirmedUnits,setConfirmedUnits]=useState<Set<string>>(new Set());
  const job = useRef(0);
  const {unique:codes,ambiguous:ambiguousCodes}=useMemo(()=>labSampleIndex(samples),[samples]);
  const ids = useMemo(() => new Map(samples.map(sample => [sample.id, sample])), [samples]);
  const sampleOptions = useMemo(() => [{ value: '', label: 'Selecione uma amostra' }, ...samples.map(sample => ({
    value: sample.id, label: [sample.label||sample.lab_code||sample.code,areas.find(area=>area.id===sample.area_id)?.name,sample.depth_from_cm!=null&&sample.depth_to_cm!=null?`${sample.depth_from_cm}–${sample.depth_to_cm} cm`:'Sem profundidade',seasons.find(season=>season.id===sample.season_id)?.name,new Date(sample.collected_at).toLocaleDateString('pt-BR'),sample.laboratory].filter(Boolean).join(' · '), searchText: [sample.code, sample.lab_code, areas.find(area => area.id === sample.area_id)?.name].filter(Boolean).join(' '),
  }))], [areas, samples,seasons]);
  const review = useMemo(() => {
    const seen = new Set(existing.map(result => key(result, result.sample_id)));
    const previousMethods = new Set(existing.map(result => JSON.stringify([result.sample_id, result.parameter, result.unit, result.method,result.material])));
    const previousParameters = new Set(existing.map(result => [result.sample_id, result.parameter].join('|')));
    return (file?.rows ?? []).map((original, index) => {
      const unitGroup=labUnitGroup(original);
      const row={...original,parameter:overrides[unitGroup]?.trim()??original.parameter,unit:unitOverrides[unitGroup]?.trim()??original.unit,method:methodOverrides[unitGroup]?.trim()??original.method,material:materialOverrides[unitGroup]?.trim()??original.material};
      const unitChanged=Object.prototype.hasOwnProperty.call(unitOverrides,unitGroup)&&!!original.unit.trim()&&row.unit.trim()!==original.unit.trim();
      const unitReady=(!unitChanged||confirmedUnits.has(unitGroup))&&row.unit.length<=100&&((!!row.unit.trim()&&(knownLabUnit(row.unit)||confirmedUnits.has(unitGroup)))||(!row.unit.trim()&&dimensionlessLabParameter(row.parameter)));
      const code = labCodeKey(row.reported_code);
      const matchKey=labMatchKey(original),match = Object.prototype.hasOwnProperty.call(manual,matchKey) ? ids.get(manual[matchKey]) : codes.get(code);
      const depthMismatch=!!match&&labDepthMismatch(row.sample_depth,match);
      const numericValid=row.value!==null&&Number.isFinite(row.value)&&Math.abs(row.value)<=1e12&&!!row.parameter.trim()&&row.parameter.length<=150&&(original.original_parameter??original.parameter).length<=150&&row.original_value.length<=200&&row.method.length<=180&&row.material.length<=100&&row.reported_code.length<=160;
      const valid=numericValid&&unitReady&&!depthMismatch;
      const signature = match && valid ? key(row, match.id) : '';
      const duplicate = !!signature && seen.has(signature);
      if (signature && !excluded.has(index)) seen.add(signature);
      const differs = match && previousParameters.has([match.id, row.parameter].join('|')) &&
        !previousMethods.has(JSON.stringify([match.id, row.parameter, row.unit, row.method,row.material]));
      return {row,original,index,code,match,matchKey,depthMismatch,valid,numericValid,unitReady,unitChanged,unitGroup,duplicate,differs,skipped:excluded.has(index)};
    });
  }, [codes, excluded, existing, file, ids, manual, overrides,unitOverrides,confirmedUnits,methodOverrides,materialOverrides]);
  const selection = useMemo(() => [...new Set((file?.rows ?? []).flatMap(row => {
    const code = row.reported_code.trim().toUpperCase();
    const matchKey=labMatchKey(row),id = Object.prototype.hasOwnProperty.call(manual,matchKey)?manual[matchKey]:codes.get(code)?.id;
    return id ? [id] : [];
  }))], [codes, file, manual]);
  const selectionKey=file?.id+':'+selection.join(','),historyReady=historyKey===selectionKey;
  const matchGroups=useMemo(()=>[...new Map(review.filter(r=>!r.skipped).map(r=>[r.matchKey,r])).values()],[review]);
  const unconfirmedMatches=matchGroups.filter(group=>!confirmedMatches.has(group.matchKey)).length;

  useEffect(() => {
    setExisting([]);
    setHistoryKey('');
    if (!online || !selection.length) { setChecking(false); return; }
    const abort = new AbortController();
    setChecking(true);
    void listLabResults(selection, abort.signal).then(results => {
      if (!abort.signal.aborted) {setExisting(results);setHistoryKey(selectionKey);setMessage(current=>current.startsWith('Não foi possível verificar os resultados já salvos.')?'Histórico conferido. Revise os vínculos e confirme quando estiver tudo correto.':current);}
    }).catch(() => { if (!abort.signal.aborted) setMessage('Não foi possível verificar os resultados já salvos. Atualize a conferência do histórico antes de importar.'); })
      .finally(() => { if (!abort.signal.aborted) setChecking(false); });
    return () => abort.abort();
  }, [online, selection,selectionKey,historyAttempt]);
  const ready = review.filter(item => !item.skipped && !item.duplicate && item.valid && item.match);
  const incomplete = review.filter(item => !item.skipped && (!item.valid || !item.match)).length;

  async function load(chosen?: File) {
    const task = ++job.current;
    setFile(null); setManual({}); setOverrides({}); setSuggested({}); setUnitOverrides({});setMethodOverrides({});setMaterialOverrides({});setConfirmedUnits(new Set());setConfirmedMatches(new Set());setExcluded(new Set()); setPage(0); setMessage('');
    if (!chosen) { setBusy(false); return; }
    setBusy(true);
    try {
      const loaded = await readLabWorkbook(chosen);
      if (task === job.current) {setFile({ name: chosen.name, base64: loaded.original, rows: loaded.rows,sheets:loaded.sheets,warnings:loaded.warnings,id:task });setExcluded(new Set(loaded.rows.flatMap((row,index)=>row.result_kind==='not_analyzed'?[index]:[])));}
    } catch (error) {
      if (task === job.current) setMessage(error instanceof Error ? error.message : 'Falha ao ler o laudo.');
    } finally { if (task === job.current) setBusy(false); }
  }
  function applyMapping(sheetIndex:number,mapping:LabMapping){
    if(!file||busy)return;const sheet=file.sheets[sheetIndex],rows=parseLabSheet(sheet.rows,sheet.name,sheet.numericValues,mapping);
    if(rows.length>2000){setMessage('A prévia ultrapassa 2.000 resultados. Reduza as colunas ou divida o arquivo.');return;}
    setFile({...file,rows,warnings:rows.length?file.warnings.filter(w=>!w.startsWith(`A aba “${sheet.name}” não teve`)):file.warnings,id:++job.current});setManual({});setConfirmedMatches(new Set());setOverrides({});setUnitOverrides({});setMethodOverrides({});setMaterialOverrides({});setConfirmedUnits(new Set());setSuggested({});setExcluded(new Set(rows.flatMap((r,i)=>r.result_kind==='not_analyzed'?[i]:[])));setPage(0);setMessage(rows.length?'Prévia atualizada somente com a aba escolhida. As demais abas não serão importadas nesta confirmação. Confira os vínculos e as unidades.':'Nenhum resultado reconhecido. Confira a linha dos títulos e as colunas selecionadas.');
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
    if (!file || busy || checking || !historyReady||unconfirmedMatches||incomplete || !ready.length || !online) return;
    const measurements=new Map<string,Set<number>>();for(const previous of existing){const identity=JSON.stringify([previous.sample_id,previous.parameter,previous.unit,previous.method,previous.material]);const values=measurements.get(identity)??new Set<number>();values.add(previous.value);measurements.set(identity,values);}
    let conflicts=0;for(const item of ready){const identity=JSON.stringify([item.match!.id,item.row.parameter,item.row.unit,item.row.method,item.row.material]),values=measurements.get(identity)??new Set<number>();if([...values].some(value=>value!==item.row.value))conflicts++;values.add(item.row.value!);measurements.set(identity,values);}
    if(conflicts&&!window.confirm(`${conflicts} resultado(s) têm valor diferente para a mesma coleta, parâmetro, unidade, método e material. Confirmar a inclusão como resultados adicionais? Os valores anteriores não serão substituídos.`))return;
    setBusy(true); setMessage('');
    try {
      const { data, error } = await precisionClient.rpc('import_precision_lab', {
        p_filename: file.name, p_file: file.base64,
        p_results: ready.map(({ row, original, match, matchKey }) => ({
          parameter:row.parameter,value:row.value,original_value:row.original_value,unit:row.unit,method:row.method,material:row.material,source:row.source,reported_code:row.reported_code,
          original_parameter: original.original_parameter ?? original.parameter, sample_id: match!.id, manually_matched: !!manual[matchKey],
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
      <LabMappingEditor sheets={file.sheets} onApply={applyMapping} disabled={busy}/>
      {!!file.warnings.length&&<ul className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm" role="status">{file.warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul>}
      {!file.rows.length&&<p role="status">Este formato precisa de configuração de leitura. Escolha as colunas acima para gerar a prévia.</p>}
      <fieldset disabled={busy} className="min-w-0 space-y-4">
      <details className="precision-options"><summary>Ajuda opcional com nomes de parâmetros</summary><Button variant="outline" size="sm" disabled={!online || busy} onClick={()=>void requestSuggestions()}>Sugerir nomes com IA</Button>
      <p className="text-xs text-gray-600">A consulta envia somente os nomes dos parâmetros ao provedor configurado, sem códigos de amostra, valores ou arquivo. A IA não decide o talhão, a coleta, o valor ou a unidade.</p></details>
      <p className="text-sm">{file.name} · {ready.length} resultados válidos · {incomplete} para conferir · {unconfirmedMatches} vínculos para confirmar{checking ? ' · verificando histórico…' : ''}</p>
      <p className="text-sm">{file.rows.filter(row=>row.result_kind==='not_analyzed').length} campos marcados como não analisados não serão importados como números. Limites como “&lt;0,1” permanecem para revisão; não são transformados em zero ou em um valor exato. As unidades são preservadas, sem conversão automática.</p>
      {file.rows.some(row=>row.value===null)&&<Button variant="outline" size="sm" onClick={()=>{if(window.confirm('Ignorar todos os resultados textuais, limites de detecção e números ambíguos desta prévia? Eles não serão salvos como valores numéricos. O arquivo original será preservado junto aos resultados confirmados.'))setExcluded(current=>new Set([...current,...file.rows.flatMap((row,index)=>row.value===null?[index]:[])]));}}>Ignorar resultados não numéricos</Button>}
      <section className="space-y-3" aria-label="Conferir vínculos das coletas"><h3 className="font-semibold">Conferir a coleta de cada amostra do laudo</h3><p className="text-sm">Escolha somente uma coleta já cadastrada. Confira o destino e marque a confirmação antes de salvar. Você pode trocar até um vínculo localizado automaticamente.</p>
       <div className="grid gap-3 lg:grid-cols-2">{matchGroups.map(({row,code,matchKey,match,depthMismatch})=><article key={matchKey} className="rounded-xl border bg-white p-4 space-y-2" data-lab-match>
        <p className="font-medium break-words">Amostra do laudo: {row.reported_code}</p><p className="text-sm break-words">{[row.source.split(': linha ')[0],row.sample_description,row.sample_area&&'Talhão informado: '+row.sample_area,row.sample_depth&&'Profundidade informada: '+row.sample_depth].filter(Boolean).join(' · ')}</p>
        <Select aria-label={`Vincular ${row.reported_code}`} value={match?.id??''} options={sampleOptions} onChange={event=>{setManual(current=>({...current,[matchKey]:event.target.value}));setConfirmedMatches(current=>{const next=new Set(current);next.delete(matchKey);return next;});}}/>
        {match?<p className="text-sm break-words"><strong>Destino:</strong> {areas.find(a=>a.id===match.area_id)?.name} · {match.label} · {match.code}{match.lab_code?' · Código laboratório: '+match.lab_code:''} · {new Date(match.collected_at).toLocaleDateString('pt-BR')} · {sampleTypes[match.sample_type]} · {match.depth_from_cm!=null&&match.depth_to_cm!=null?`${match.depth_from_cm}–${match.depth_to_cm} cm`:'Profundidade não informada'} · Safra: {seasons.find(season=>season.id===match.season_id)?.name??'Não informada'}</p>:<p className="text-sm text-amber-700">{ambiguousCodes.has(code)?'Este código corresponde a várias coletas; selecione o destino correto.':'Amostra sem correspondência — selecione a coleta existente.'}</p>}
        {depthMismatch&&<p role="alert" className="text-sm text-red-700">A profundidade do laudo difere da coleta. Escolha a coleta correta antes de continuar.</p>}
        <label className="flex gap-2 text-sm"><input type="checkbox" disabled={!match||depthMismatch} checked={confirmedMatches.has(matchKey)} onChange={event=>{const checked=event.target.checked;setConfirmedMatches(current=>{const next=new Set(current);if(checked)next.add(matchKey);else next.delete(matchKey);return next;});}}/>Conferi esta coleta: {row.reported_code}</label>
        <button type="button" className="text-sm underline" onClick={()=>setExcluded(current=>new Set([...current,...review.filter(item=>item.matchKey===matchKey).map(item=>item.index)]))}>Ignorar esta amostra do laudo</button>
       </article>)}</div>
      </section>
      {selection.length>0&&!historyReady&&!checking&&<Button variant="outline" onClick={()=>setHistoryAttempt(n=>n+1)}>Atualizar conferência do histórico</Button>}
      <div className="overflow-x-auto">
        <table className="precision-import-table w-full min-w-[790px] text-left text-sm">
          <thead><tr>{['Amostra e talhão', 'Parâmetro', 'Resultado original', 'Unidade e método', 'Conferência'].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
          <tbody>{review.slice(page * 25, (page + 1) * 25).map(({ row, original, index, code, match,matchKey, numericValid,unitReady,unitChanged,unitGroup, duplicate, differs, skipped }) =>
            <tr className="border-t align-top" key={index}>
              <td className="p-2" data-label="Amostra e talhão">
                <span className="break-all">{row.reported_code}</span><br />
                {match && <span>{areas.find(area => area.id === match.area_id)?.name} · {sampleTypes[match.sample_type]}</span>}
                {!skipped&&<small className="mt-1 block">Confira ou altere a coleta no quadro acima.</small>}
              </td>
              <td className="p-2" data-label="Parâmetro">
                <input className="w-full rounded border px-1 py-1" aria-label={'Parâmetro da linha ' + (index + 1)}
                  value={overrides[unitGroup] ?? row.parameter} maxLength={150} onChange={event => setOverrides(previous => ({ ...previous, [unitGroup]: event.target.value }))} />
                {suggested[original.parameter] && suggested[original.parameter] !== row.parameter && <button type="button" className="mt-1 block text-brand-700 underline"
                  onClick={() => setOverrides(previous => ({ ...previous, [unitGroup]: suggested[original.parameter] }))}>Aceitar {suggested[original.parameter]}</button>}
                <small>{row.source}</small>
              </td>
              <td className="p-2" data-label="Resultado original">{row.original_value || '—'}{row.value!==null&&row.value!==labNumber(row.original_value.replace(/%$/,''))&&<small className="mt-1 block text-brand-700">Valor numérico a importar: {row.value.toLocaleString('pt-BR',{maximumFractionDigits:12})}</small>}</td>
              <td className="p-2" data-label="Unidade e método"><Input aria-label={'Unidade da linha '+(index+1)} value={unitOverrides[unitGroup]??original.unit} maxLength={100} list="precision-lab-units" placeholder={dimensionlessLabParameter(row.parameter)?'Adimensional — sem unidade':'Informe a unidade do laudo'} onChange={event=>{setUnitOverrides(previous=>({...previous,[unitGroup]:event.target.value}));setConfirmedUnits(previous=>{const next=new Set(previous);next.delete(unitGroup);return next;});}}/>
                {dimensionlessLabParameter(row.parameter)&&!row.unit.trim()&&<small className="block">Adimensional — não exige unidade.</small>}
                {!unitReady&&<span className="text-xs text-amber-700">Confira a unidade no laudo. Os valores não são convertidos.</span>}
                {(unitChanged||!!row.unit&&!knownLabUnit(row.unit))&&<label className="mt-2 block text-xs"><input type="checkbox" className="mr-1" checked={confirmedUnits.has(unitGroup)} onChange={event=>{const checked=event.target.checked;setConfirmedUnits(previous=>{const next=new Set(previous);if(checked)next.add(unitGroup);else next.delete(unitGroup);return next;});}}/>{unitChanged?'Conferi a correção da unidade; o valor não foi convertido.':'Conferi esta unidade no laudo'}</label>}
                <Input aria-label={'Método da linha '+(index+1)} value={methodOverrides[unitGroup]??original.method} maxLength={180} placeholder="Método / extrator (se informado)" onChange={event=>setMethodOverrides(previous=>({...previous,[unitGroup]:event.target.value}))}/>
                <Input aria-label={'Material da linha '+(index+1)} value={materialOverrides[unitGroup]??original.material} maxLength={100} placeholder="Material (se informado)" onChange={event=>setMaterialOverrides(previous=>({...previous,[unitGroup]:event.target.value}))}/></td>
              <td className="p-2" data-label="Conferência">
                <span className={!match||!numericValid||!unitReady?'text-amber-700':'text-brand-700'}>{duplicate ? 'Já registrado ou repetido no arquivo' : !match ? ambiguousCodes.has(code)?'Código repetido: escolha a coleta correta':'Amostra sem correspondência'
                  : !numericValid ? row.result_kind==='ambiguous_number'?'Separador decimal ambíguo — configure a leitura':row.result_kind==='not_analyzed'?'Não analisado — não será salvo como zero':'Resultado inválido, textual ou limite de detecção' : !unitReady?'Unidade precisa de conferência':differs ? 'Unidade ou método difere do histórico'
                    : Object.prototype.hasOwnProperty.call(manual,matchKey) ? 'Vínculo manual' : 'Código localizado'}</span>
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
        <Button disabled={!online || busy || checking || !historyReady||!!unconfirmedMatches||!!incomplete || !ready.length} onClick={() => void confirm()}>Confirmar importação</Button>
      </div>
      </fieldset>
    </>}
  </section>;
}
