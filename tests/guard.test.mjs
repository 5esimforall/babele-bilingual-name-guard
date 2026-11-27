import test from "node:test";
import assert from "node:assert/strict";
import {deduplicateName, guardConverter, installGuard} from "../module/scripts/guard.mjs";

test("collapse only equivalent original and translation in precise concatenated output",()=>{
 for(const [result,original,translation,expected] of [
  ["Summon Construct Summon Construct","Summon Construct","Summon Construct","Summon Construct"],
  ["SUMMON  CONSTRUCT Summon Construct","Summon Construct","SUMMON  CONSTRUCT","SUMMON  CONSTRUCT"],
  ["构装召唤术 Summon Construct","Summon Construct","构装召唤术","构装召唤术 Summon Construct"],
  ["Duran Duran Duran","Duran","Duran Duran","Duran Duran Duran"],
  ["Duran Duran Duran Duran","Duran Duran","Duran Duran","Duran Duran"],
  ["Fireball Fireball Fireball","Fireball","Fireball","Fireball Fireball Fireball"],
  ["Fireball","Fireball","Fireball","Fireball"],
  ["Unknown Unknown","Unknown",undefined,"Unknown Unknown"],
  ["","","",""]
 ]) assert.equal(deduplicateName(result,original,translation),expected);
});
for(const name of ["dynamicname","advancementitemsConverter"]) {
 test(name+" retains call context, options and sync return",()=>{
  const context={prefix:""},calls=[];
  const converter=function(original,translation,data,...rest) { calls.push(rest); return this.prefix+translation+" "+(original??data.name); };
  const guarded=guardConverter(name,converter);
  assert.equal(guarded.call(context,undefined,"Test",{name:"Test"},"extra"),"Test");
  assert.deepEqual(calls,[["extra"]]);
  assert.equal(guardConverter(name,guarded),guarded);
 });
}
test("async conversion and optional hooks retain behavior",async()=>{
 const fn=async(o,t)=>t+" "+o;fn.prepare=()=>42;fn.extract=()=>"extracted";
 const guarded=guardConverter("dynamicname",fn);
 assert.equal(await guarded("Test","Test"),"Test");
 assert.equal(guarded.prepare(),42);assert.equal(guarded.extract(),"extracted");
});
test("item conversion snapshots originals before upstream in-memory mutations",()=>{
 const fn=(items,translations)=>items.map(item=>Object.assign(item,{name:translations[item.name].name+" "+item.name,retained:true}));
 const guard=guardConverter("itemsConverter",fn);
 const result=guard([{_id:"a",name:"Test"},{_id:"b",name:"Fireball"}],{Test:{name:"Test"},Fireball:{name:"火球术"}});
 assert.deepEqual(result.map(r=>r.name),["Test","火球术 Fireball"]);
 assert.ok(result.every(r=>r.retained));
 assert.equal(result[0]._id,"a");
});
test("unrelated and object converters are untouched",()=>{
 const fn=()=>42,obj={translate:()=>42};
 assert.equal(guardConverter("effects",fn),fn);
 assert.equal(guardConverter("dynamicname",obj),obj);
});
test("registrations before and after installation are protected; install is idempotent",()=>{
 const registry={};
 const babele={get converters(){return Object.freeze({...registry});},
 registerConverters(input){for(const [name,fn] of Object.entries(input))registry[name]={fn};return this;}};
 babele.registerConverters({dynamicname:(o,t)=>t+" "+o});
 installGuard(babele);const wrapped=babele.registerConverters;installGuard(babele);
 assert.equal(wrapped,babele.registerConverters);
 assert.equal(registry.dynamicname.fn("Test","Test"),"Test");
 assert.equal(babele.registerConverters({advancementitemsConverter:(o,t)=>t+" "+o}),babele);
 assert.equal(registry.advancementitemsConverter.fn("Test","Test"),"Test");
});

test("official 1.0.202 converters keep original translation behavior except duplicate names",{skip:!process.env.UPSTREAM_CONVERTERS},async()=>{
 const fs=await import("node:fs/promises");
 const text=await fs.readFile(process.env.UPSTREAM_CONVERTERS,"utf8");
 const {registerAddons}=await import("data:text/javascript;base64,"+Buffer.from(text).toString("base64"));
 let bilingual=true;const registry={};
 globalThis.game={settings:{get:()=>bilingual}};
 globalThis.foundry={utils:{mergeObject:(a,b)=>Object.assign(a,b)}};
 globalThis.fetch=async()=>({ok:true,json:async()=>({})});
 const babele={get converters(){return registry;},registerConverters:input=>Object.assign(registry,input),registerMapping(){}};
 installGuard(babele);await registerAddons(babele);
 for(const name of ["dynamicname","advancementitemsConverter"]) {
  assert.equal(registry[name]("Test","Test",{}),"Test");
  assert.equal(registry[name]("Fireball","火球术",{}),"火球术 Fireball");
  assert.equal(registry[name]("Test",null,{}),"Test");
  bilingual=false;assert.equal(registry[name]("Fireball","火球术",{}),"火球术");bilingual=true;
 }
 const items=()=>[{_id:"a",name:"Test",system:{}},{_id:"b",name:"Fireball",system:{}}];
 const translations={Test:{name:"Test",description:"kept"},Fireball:{name:"火球术"}};
 let result=registry.itemsConverter(items(),translations);
 assert.deepEqual(result.map(r=>r.name),["Test","火球术 Fireball"]);
 assert.equal(result[0].system.description.value,"kept");
 bilingual=false;result=registry.itemsConverter(items(),translations);
 assert.deepEqual(result.map(r=>r.name),["Test","火球术"]);
});
