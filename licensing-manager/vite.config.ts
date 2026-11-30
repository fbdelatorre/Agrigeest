import {defineConfig,loadEnv} from 'vite';
import {validateClientBuildEnvironment} from '../src/features/licensing/clientConfiguration';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
export default defineConfig(({mode})=>{const root=fileURLToPath(new URL('.',import.meta.url));validateClientBuildEnvironment(loadEnv(mode,root,'VITE_LICENSING_'));return {root,envPrefix:'VITE_LICENSING_',plugins:[react()],server:{host:'127.0.0.1',port:4180,strictPort:true},build:{outDir:'dist.local',emptyOutDir:true}};});
