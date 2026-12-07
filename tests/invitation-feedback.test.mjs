import test from 'node:test';import assert from 'node:assert/strict';
import {teamSessionExpired,teamProblem} from '../src/features/licensing/team.ts';
import {pilotPlanProblem} from '../src/features/licensing/pilotPlans.ts';
test('session rejection is distinct from missing invitations, quota and network failure',()=>{
 for(const error of [{message:'TEAM_SESSION_REQUIRED'},{message:'JWT expired',code:'PGRST301'},{status:401,message:'Unauthorized'}]){
  assert.equal(teamSessionExpired(error),true);assert.match(teamProblem(error),/mesma conta/);assert.match(pilotPlanProblem(error),/não enviados/);
 }
 assert.equal(teamSessionExpired({message:'TEAM_LIMIT_REACHED'}),false);assert.match(teamProblem({message:'TEAM_LIMIT_REACHED'}),/vagas/);
 assert.equal(teamSessionExpired({message:'Failed to fetch'}),false);
});
