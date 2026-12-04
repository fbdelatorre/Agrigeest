import type {LucideIcon} from 'lucide-react';
import type {ReactNode} from 'react';
import './licensePages.css';

export function jumpToLicenseSection(id:string){const element=document.getElementById(id);if(element){if(element instanceof HTMLDetailsElement)element.open=true;element.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}}

export function LicenseSectionHeading({icon:Icon,title,description,action}:{icon:LucideIcon;title:string;description?:string;action?:ReactNode}){
 return <header className="license-section-heading"><div className="license-section-icon"><Icon size={22} aria-hidden="true"/></div><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{action&&<div className="license-section-action">{action}</div>}</header>;
}
export function LicenseMetric({icon:Icon,label,value,hint}:{icon:LucideIcon;label:string;value:ReactNode;hint?:string}){
 return <div className="license-metric"><span className="license-metric-icon"><Icon size={20} aria-hidden="true"/></span><div><span className="license-muted">{label}</span><strong>{value}</strong>{hint&&<small>{hint}</small>}</div></div>;
}
export function LicenseCapacity({label,used,limit}:{label:string;used:number;limit:number}){
 const ratio=limit>0?Math.min(100,Math.max(0,used/limit*100)):0;
 return <div className={'license-capacity'+(used>limit?' is-over-limit':'')}><div><span>{label}</span><strong>{used} <small>de {limit}</small></strong></div><div className="license-capacity-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(limit,used)} aria-valuenow={used}><span style={{width:ratio+'%'}}/></div></div>;
}
