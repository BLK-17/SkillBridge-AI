import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSkillWorkflow } from '../components/student/skillWorkflow.js';

test('merges role gaps without duplicating skills and keeps target milestone out of scores', () => {
    const result = buildSkillWorkflow({ skills: [{skillId:'git',name:'Git',currentLevel:50,targetLevel:60}], gaps:[{skillId:'git',skillName:'Git',currentLevel:50,targetLevel:80},{skillId:'api',skillName:'REST API',currentLevel:0,targetLevel:70}] });
    assert.equal(result.skills.length,2);
    assert.equal(result.skills[0].target,80);
    assert.equal(result.nextSkill.id,'git');
    assert.equal(result.stages[4].length,0);
});
test('retains same-stage, reverse-stage and unlisted prerequisite relationships', () => {
    const result = buildSkillWorkflow({skills:[{id:'js',name:'JavaScript',have:100},{id:'py',name:'Python',have:20}],dependencies:[{sourceSkillId:'js',targetSkillId:'py',relationshipType:'related'},{sourceSkillName:'Python',targetSkillName:'JavaScript',relationshipType:'prerequisite'},{sourceSkillName:'Logic',targetSkillId:'js',relationshipType:'prerequisite'}]});
    assert.equal(result.dependencies.length,3);
    assert.equal(result.dependencies[1].to,'js');
    assert.equal(result.dependencies[2].fromName,'Logic');
    assert.equal(result.nextSkill.id,'py');
});
test('empty and invalid numeric values never fabricate progress', () => {
    assert.equal(buildSkillWorkflow({}).nextSkill,null);
    const result=buildSkillWorkflow({skills:[{name:'Git',score:'invalid'},{name:'SQL',score:150}]});
    assert.equal(result.skills[0].score,0);
    assert.equal(result.skills[1].score,100);
});
