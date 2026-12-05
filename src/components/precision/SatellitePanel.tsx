import {useEffect,useRef,useState} from 'react';
import {Satellite,CalendarDays,History,ArrowRight} from 'lucide-react';
import {supabase} from '../../lib/supabase';
import {dateToInputValue} from '../../utils/dateHelpers';
import {useOfflineStorage} from '../../hooks/useOfflineStorage';
import PrecisionMap,{type IndexImage,type MapField} from '../farmMap/PrecisionMap';
import Button from '../ui/Button';import Input from '../ui/Input';import Select from '../ui/Select';
import {daysBetween,vegetationColors,type SatelliteProduct} from '../../../supabase/functions/precision-sentinel/processing';

type Scene={date:string;time:string;sceneCloud:number;scene:string};
type Inspection={scene:Scene;index:SatelliteProduct;resolution:number;imagery:IndexImage|null;covered:number|null;valid:number|null;cloudPercent:number|null;validFieldPercent?:number|null;
 statistics:{mean:number;min:number;max:number;deviation:number;histogram:{lowEdge:number;highEdge:number;count:number}[]}|null};
type Props={area:string;fields:MapField[];online:boolean;historyOnly?:boolean;onSearch?:()=>void};
const initialRange=()=>{const end=new Date(),start=new Date(end);start.setDate(start.getDate()-30);return[dateToInputValue(start),dateToInputValue(end)];};
const format=(value:number)=>value.toLocaleString('pt-BR',{maximumFractionDigits:3});
const displayDate=(date:string)=>date.split('-').reverse().join('/');
const productOptions=[{value:'RGB',label:'RGB · cor natural'},{value:'NDVI',label:'NDVI · vigor da vegetação'},{value:'GNDVI',label:'GNDVI · resposta da vegetação'}];
async function requestSentinel<T>(body:object){
 const {data,error}=await supabase.functions.invoke<T>('precision-sentinel',{body:JSON.stringify(body)});
 if(!error&&data)return data;
 if(error&&'context'in error&&error.context instanceof Response){const result=await error.context.json().catch(()=>null);if(typeof result?.error==='string')throw new Error(result.error);}
 throw new Error('Serviço Sentinel‑2 indisponível. Confira sua conexão e tente novamente.');
}
export default function SatellitePanel(props:Props){return <SatelliteQuery key={props.area} {...props}/>;}
function SatelliteQuery({area,fields,online,historyOnly=false,onSearch}:Props){
 const [[from,to],setRange]=useState(initialRange),[clouds,setClouds]=useState(20),[index,setIndex]=useState<SatelliteProduct>('NDVI');
 const [catalog,setCatalog]=useState<{dates:Scene[];limited:boolean;clouds:number}>(),[first,setFirst]=useState(''),[second,setSecond]=useState(''),[compare,setCompare]=useState(false);
 const [busy,setBusy]=useState(false),[visible,setVisible]=useState(true),[basemap,setBasemap]=useState(true),[message,setMessage]=useState(''),[inspection,setInspection]=useState<Inspection[]>([]);
 const mapPanel=useRef<HTMLDivElement>(null),writing=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 // Keep the existing scope and history key so previously consulted indices remain available.
 const [history,setHistory]=useOfflineStorage<Inspection[]>('precision-sentinel:'+area,[]);
 const available=fields.some(field=>field.properties.id===area),activeCatalog=catalog?.clouds===clouds?catalog:undefined;
 const dateOptions=[{value:'',label:activeCatalog?'Selecione uma data':'Busque as datas disponíveis'},...(activeCatalog?.dates??[]).map(date=>({value:date.time,label:displayDate(date.date)+' · '+format(date.sceneCloud)+'% de nuvens'}))];
 const savedHistory=history.filter(result=>result.index===index).sort((a,b)=>b.scene.time.localeCompare(a.scene.time));
 const rangeValid=Number.isInteger(clouds)&&clouds>=0&&clouds<=100&&daysBetween(from,to)>=0&&daysBetween(from,to)<=90;
 function changeRange(next:string[]){setRange(next);setCatalog(undefined);setFirst('');setSecond('');}
 async function search(){
  if(writing.current||!online||!available||!rangeValid)return;writing.current=true;setBusy(true);setMessage('');setInspection([]);setCatalog(undefined);
  try{const result=await requestSentinel<{dates:Scene[];limited:boolean}>({action:'catalog',area,from,to,clouds});if(!mounted.current)return;setCatalog({...result,clouds});setFirst(result.dates[0]?.time??'');setSecond('');if(!result.dates.length)setMessage('Nenhuma imagem encontrada neste período. Amplie as datas ou permita mais nuvens em “Outras datas e opções”.');}
  catch(error){if(mounted.current)setMessage((error as Error).message);}finally{writing.current=false;if(mounted.current)setBusy(false);}
 }
 async function load(){
  if(!online||!available||!first||(compare&&(!second||first===second))||writing.current)return;writing.current=true;setBusy(true);setMessage('');
  try{const results=await Promise.all([first,...(compare&&second?[second]:[])].map(time=>requestSentinel<Inspection>({action:'inspect',area,time,clouds,index})));if(!mounted.current)return;
   setInspection(results);setVisible(true);setHistory(previous=>[...new Map([...previous,...results.map(result=>({...result,imagery:null}))].map(result=>[result.index+result.scene.time,result])).values()].sort((a,b)=>a.scene.time.localeCompare(b.scene.time)).slice(-100));
  }catch(error){if(mounted.current)setMessage((error as Error).message);}finally{writing.current=false;if(mounted.current)setBusy(false);}
 }
 async function openHistory(saved:Inspection){
  if(writing.current||!available)return;
  const cached=inspection.find(result=>result.index===saved.index&&result.scene.time===saved.scene.time&&result.imagery);
  if(!cached&&!online){setMessage(saved.index==='RGB'?'Conecte-se para abrir esta imagem RGB. O registro da consulta permanece salvo no histórico.':'Conecte-se para abrir a imagem deste índice. As estatísticas salvas continuam disponíveis abaixo.');return;}
  writing.current=true;setBusy(true);setMessage('');
  try{const result=cached??await requestSentinel<Inspection>({action:'inspect',area,time:saved.scene.time,index:saved.index,clouds:100});if(!mounted.current)return;setIndex(saved.index);setInspection([result]);setVisible(true);
   requestAnimationFrame(()=>mapPanel.current?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}));
  }catch(error){if(mounted.current)setMessage((error as Error).message);}finally{writing.current=false;if(mounted.current)setBusy(false);}
 }
 const historyList=<div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="precision-section-title">Imagens e índices consultados</h3><p className="precision-description">Salvos neste dispositivo para o talhão selecionado. Toque em um registro para abrir a imagem.</p></div>
  <Select label="Visualização do histórico" value={index} disabled={busy} options={productOptions} onChange={event=>setIndex(event.target.value as SatelliteProduct)}/></div>
  {!savedHistory.length?<div className="precision-empty"><History size={26} aria-hidden="true"/><strong>Nenhum {index} salvo neste talhão</strong><p className="text-sm">As consultas de imagem aparecerão aqui para acompanhar a evolução.</p>{onSearch&&<Button variant="outline" size="sm" className="mt-3" onClick={onSearch}>Buscar imagens do talhão</Button>}</div>
   :<ul className="space-y-2">{savedHistory.map(result=><li key={result.scene.time+result.index}><button type="button" disabled={busy||!available} onClick={()=>void openHistory(result)} aria-label={`Abrir ${result.index} de ${result.scene.date} no mapa`} className="precision-history-row disabled:opacity-50">
    <span><strong>{displayDate(result.scene.date)}</strong><small>{result.index==='RGB'?'RGB · cor natural':result.index+' · '+(result.statistics?'Média '+format(result.statistics.mean):'Sem pixels válidos')}</small></span>
    {result.index!=='RGB'&&result.statistics&&<meter className="w-24 self-center" min={-1} max={1} value={result.statistics.mean} aria-label={`Média de ${index} em ${result.scene.date}`}/>}<ArrowRight size={17} className="self-center text-brand-700" aria-hidden="true"/>
   </button></li>)}</ul>}
 </div>;
 return <section className="space-y-5" data-satellite-panel>
  {!available?<div className="precision-empty"><Satellite size={30} aria-hidden="true"/><strong>{area?'Este talhão ainda não tem limite cadastrado':'Escolha o talhão acima'}</strong><p className="text-sm">{area?'Cadastre o contorno do talhão no mapa da fazenda para consultar suas imagens.':'Depois, consulte uma data para visualizar a imagem de satélite.'}</p></div>:<>
   {!historyOnly&&<div className="precision-panel space-y-4"><div><p className="precision-step">Imagem do talhão</p><h3 className="precision-section-title">Escolha a imagem e a data</h3><p className="precision-description">Veja as cores naturais em RGB ou o vigor da vegetação em NDVI e GNDVI. A busca começa nos últimos 30 dias, com até 20% de nuvens.</p></div>
    <div className="precision-satellite-toolbar"><Select label="Visualização" value={index} options={productOptions} disabled={busy} onChange={event=>{setIndex(event.target.value as SatelliteProduct);setInspection([]);}}/><Select label="Data da imagem" value={first} options={dateOptions} disabled={busy||!activeCatalog?.dates.length} onChange={event=>{setFirst(event.target.value);setInspection([]);}}/>
     {activeCatalog?.dates.length?<><Button onClick={()=>void load()} disabled={!online||busy||!first||(compare&&(!second||first===second))}>Exibir imagem</Button><Button variant="outline" onClick={()=>void search()} disabled={!online||busy||!rangeValid}>Atualizar datas</Button></>:<Button onClick={()=>void search()} disabled={!online||busy||!rangeValid}>Buscar datas</Button>}
    </div>
    <details className="precision-options"><summary>Outras datas e opções</summary><div className="grid gap-3 sm:grid-cols-2">
     <Input label="Imagens desde" type="date" value={from} disabled={busy} onChange={event=>changeRange([event.target.value,to])}/><Input label="Imagens até" type="date" value={to} disabled={busy} onChange={event=>changeRange([from,event.target.value])}/>
     <Input label="Máximo de nuvens (%)" type="number" min={0} max={100} value={Number.isFinite(clouds)?clouds:''} disabled={busy} onChange={event=>{setClouds(event.target.value===''?NaN:Number(event.target.value));setCatalog(undefined);}}/>
    </div><p className="precision-description mt-3">Consulte um intervalo de até 90 dias. A porcentagem de nuvens se refere à cena inteira.</p>
     <label className="mt-3 flex gap-2 items-center text-sm"><input type="checkbox" checked={compare} disabled={busy} onChange={event=>{setCompare(event.target.checked);setSecond('');}}/>Comparar duas datas no mapa</label>
     {compare&&<div className="mt-3"><Select label="Segunda data para comparar" value={second} options={dateOptions} disabled={busy||!activeCatalog?.dates.length} onChange={event=>setSecond(event.target.value)}/></div>}
    </details>
    {!rangeValid&&<p role="status" className="precision-notice">Confira as datas (intervalo máximo de 90 dias) e o limite de nuvens, entre 0 e 100%.</p>}
    {!online&&<p className="precision-notice">Conecte-se para buscar datas e imagens de satélite.</p>}
    {activeCatalog?.limited&&<p className="precision-notice">Há mais imagens disponíveis. Reduza o intervalo para consultar todas as datas.</p>}
   </div>}
   {historyOnly&&<div className="precision-panel">{historyList}</div>}
  </>}
  {busy&&<p role="status" className="precision-notice">Consultando Sentinel‑2…</p>}{message&&<p role="status" className="precision-notice">{message}</p>}
  {available&&(!historyOnly||inspection.length>0)&&<div ref={mapPanel} className="space-y-4" data-satellite-map>
   <div className="flex flex-wrap items-center gap-4 text-sm"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={basemap} onChange={event=>setBasemap(event.target.checked)}/>Imagem de fundo</label>
    {inspection.length>0&&<label className="inline-flex items-center gap-2"><input type="checkbox" checked={visible} onChange={event=>setVisible(event.target.checked)}/>Exibir camada {inspection[0].index}</label>}
   </div>
   {inspection.length>0&&inspection[0].index!=='RGB'&&<div className="flex flex-wrap items-center gap-2 text-xs text-gray-600"><span>−1</span><span className="flex overflow-hidden rounded">{vegetationColors.map(color=><span key={color} className="h-3 w-6" style={{backgroundColor:color}}/>)}</span><span>+1</span><span>Escala {inspection[0].index}</span></div>}
   {!inspection.length?<div className="precision-map-frame"><PrecisionMap fields={fields} points={[]} zones={[]} focus={area} basemap={basemap&&online}/></div>
    :<div className={inspection.length>1?'grid gap-5 xl:grid-cols-2':'space-y-5'}>{inspection.map(result=><article key={result.scene.time+result.index} className="space-y-3">
     <div className="flex items-center gap-2"><CalendarDays size={18} className="text-brand-700" aria-hidden="true"/><h3 className="precision-section-title">{displayDate(result.scene.date)} · {result.index}</h3></div>
     <div className="precision-map-frame"><PrecisionMap fields={fields} points={[]} zones={[]} focus={area} basemap={basemap&&online} imagery={visible?result.imagery??undefined:undefined}/></div>
     {result.index==='RGB'?<p className="precision-description">Cor natural da aquisição selecionada, com brilho ajustado para visualização. Nuvens e sombras permanecem visíveis; esta imagem não é um índice de vegetação.</p>:result.statistics?<div className="precision-stats">{[['Média',result.statistics.mean],['Mínimo',result.statistics.min],['Máximo',result.statistics.max],['Desvio',result.statistics.deviation]].map(([label,value])=><div key={String(label)} className="precision-stat"><span>{label}</span><strong>{format(Number(value))}</strong></div>)}</div>:<p className="precision-notice">Esta aquisição não tem pixels válidos para o talhão. Escolha outra data.</p>}
     <details className="precision-options"><summary>{result.index==='RGB'?'Detalhes da imagem':'Qualidade da imagem e estatísticas'}</summary><p className="precision-description">Aquisição {result.scene.time.replace('T',' ').slice(0,19)} UTC · Resolução {result.resolution??10} m.</p><p className="precision-description">Nuvens na cena: {format(result.scene.sceneCloud)}%{result.index!=='RGB'&&<> · Nuvens e sombras na parte observada do talhão: {result.cloudPercent===null?'indisponível':format(result.cloudPercent)+'%'}.</>}</p>{result.index!=='RGB'&&<p className="precision-description">Pixels válidos: {result.valid}{result.covered?` de ${result.covered} observados`:''}{typeof result.validFieldPercent==='number'?` · ${format(result.validFieldPercent)}% da grade do talhão`:''}.</p>}
      {result.index!=='RGB'&&result.statistics&&<ul className="mt-3 space-y-1 text-xs text-gray-600" aria-label="Distribuição por faixa">{result.statistics.histogram.map(bin=><li key={bin.lowEdge}>{format(bin.lowEdge)} a {format(bin.highEdge)} · {bin.count} pixels</li>)}</ul>}
     </details>
    </article>)}</div>}
   {inspection.length===2&&inspection[0].statistics&&inspection[1].statistics&&<p className="precision-notice">Diferença entre médias (segunda data menos primeira): <strong>{format(inspection[1].statistics.mean-inspection[0].statistics.mean)}</strong>.</p>}
  </div>}
  {available&&!historyOnly&&history.length>0&&<details className="precision-options"><summary>Histórico de imagens e índices deste talhão</summary>{historyList}</details>}
 </section>;
}
