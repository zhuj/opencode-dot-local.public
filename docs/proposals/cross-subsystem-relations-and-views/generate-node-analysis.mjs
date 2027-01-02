import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { stripTypeScriptTypes } from 'node:module';

const out = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(out, '../../..');
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const load = async p => import(pathToFileURL(path.join(root,p)));
const definitions = [
 ['archimate/vocabulary.ts','archimateVocabulary'], ['bpmn/vocabulary.ts','bpmnVocabulary'],
 ['dfd/vocabulary.ts','dfdVocabulary'], ['wbs/vocabulary.ts','wbsVocabulary'],
 ['planning/vocabulary.ts','planningVocabulary'], ['estimation/vocabulary.ts','estimationVocabulary'],
 ['mindmap/vocabulary.ts','mindmapVocabulary'], ['dependencies/vocabulary.ts','dependenciesVocabulary'],
 ['safe/vocabulary/unified.ts','safeVocabulary'], ['base/universal.ts','universalVocabulary'],
];
const vocabularies=[];
for(const [p,exp] of definitions){const sourceFile='src/subsystems/'+p; const m=await load(sourceFile);vocabularies.push({...m[exp],sourceFile});}
const bpmnModule=await load('src/subsystems/bpmn/vocabulary.ts');
const {createContext:createBpmnContext}=await load('src/subsystems/bpmn/model-context.ts');
const {validateBpmn}=await load('src/subsystems/bpmn/validation.ts');
const bpmnReferenceRoles={processId:'direct-process-scope-except-pool-representation',participantId:'participant-scope',laneId:'lane-responsibility',activityId:'boundary-attachment',calledProcessId:'invoked-process',messageId:'payload-reference'};
// The target function alone accepts fields that a particular owner does not
// declare. Intersect it with that exact node/edge descriptor's properties, as
// createContext does, before enumerating an existing property reference.
function bpmnPropertyReferences(owners,ownerKind){
  return owners.flatMap(owner=>bpmnModule.bpmnReferenceFields.filter(field=>Object.hasOwn(owner.properties??{},field)).map(field=>({
    referencePath:'bpmn:'+owner.id+'.properties.'+field,
    ownerKind,ownerType:'bpmn:'+owner.id,localOwnerType:owner.id,path:'properties.'+field,field,
    targetTypes:[...(bpmnModule.bpmnReferenceTargetTypes(field,owner.id)??[])].map(id=>'bpmn:'+id),
    cardinality:'single-string-reference-when-present',
    role:owner.id==='participant'&&field==='processId'?'represents-top-level-process':bpmnReferenceRoles[field],
    sourceFile:'src/subsystems/bpmn/vocabulary.ts',
    validationSourceFile:ownerKind==='node'?'src/subsystems/bpmn/model-context.ts':'src/subsystems/bpmn/validation.ts',
  })));
}
const bpmnNodeReferences=bpmnPropertyReferences(bpmnModule.bpmnVocabulary.nodeTypes,'node');
const bpmnRelationshipReferences=bpmnPropertyReferences(bpmnModule.bpmnVocabulary.edgeTypes,'relationship');
const bpmnScopeReferences=bpmnNodeReferences.filter(r=>['participantId','laneId'].includes(r.field)||(r.field==='processId'&&r.localOwnerType!=='participant'));
const bpmnScopeOwnerIds=[...new Set(bpmnScopeReferences.map(r=>'node:'+r.ownerType))].sort(compare);
const bpmnMemberPairs=bpmnScopeReferences.flatMap(r=>r.targetTypes.map(t=>['node:'+r.ownerType,'node:'+t]));
const bpmnReferencePolicy={
  referenceFields:[...bpmnModule.bpmnReferenceFields],nodePropertyReferences:bpmnNodeReferences,relationshipPropertyReferences:bpmnRelationshipReferences,
  counts:{nodeOwnerTypes:new Set(bpmnNodeReferences.map(r=>r.ownerType)).size,nodeFieldDeclarations:bpmnNodeReferences.length,nodeReferenceTriples:bpmnNodeReferences.reduce((sum,r)=>sum+r.targetTypes.length,0),nodeEndpointPairs:new Set(bpmnNodeReferences.flatMap(r=>r.targetTypes.map(t=>r.ownerType+'\0'+t))).size,relationshipFieldDeclarations:bpmnRelationshipReferences.length,relationshipReferenceTriples:bpmnRelationshipReferences.reduce((sum,r)=>sum+r.targetTypes.length,0)},
  status:'existing-source-property-references;not-additional-registered-edge-types',
  resolution:'Resolve only declared properties on current-version BPMN owners against existing BPMN entities in the same model context; qualified foreign objects are not valid BPMN reference targets.',
  sourceFiles:['src/subsystems/bpmn/vocabulary.ts','src/subsystems/bpmn/model-context.ts','src/subsystems/bpmn/validation.ts','src/subsystems/bpmn/connection-rules.ts'],
  scopeResolution:{
    currentImplementation:'createContext returns validated references, process/participant scopes and ambiguousParticipants; it does not emit a member-of predicate or a path-provenance record.',
    participantPrecedence:'For a participant, its own ID; otherwise explicit participantId, then referenced lane scope, then attached activity scope.',
    processPrecedence:'Explicit processId, then referenced lane scope, then attached activity scope, then the resolved participant processId.',
    inheritance:'Resolve nested processId paths to a top-level process. Prefer the direct participant, then a participant inherited through that process path, then infer a participant only if exactly one pool references the top-level process.',
    ambiguity:'If multiple pools reference the root and no direct/inherited participant disambiguates it, preserve unresolved/ambiguous participant scope; do not choose a pool by geometry.',
    lane:'Only an explicitly declared laneId is a lane reference. The current Scope object has no inherited laneId; boundary attachment does not automatically create lane membership.',
    representation:'participant.processId points from pool to represented top-level process. Bare process nodes do not receive a pool in current createContext; an inverse represented-by read is distinct from child membership.',
    exclusions:'activityId attaches a boundary event; calledProcessId invokes a reusable process; messageId names payload. None is itself a membership predicate. A scope path may traverse activityId without making the attached activity the containing process.',
  },
};
const legacy=await load('src/subsystems/safe/vocabulary/legacy.ts');
const compatibilityVocabularies=[legacy.safeCoreVocabulary,legacy.safeAiVocabulary].map(v=>({...v,sourceFile:'src/subsystems/safe/vocabulary/legacy.ts',status:'compatibility-profile-not-an-additional-canonical-domain'}));
// The historical Structree descriptor is self-contained, but its module also
// re-exports the renderer-dependent current native catalog. Extract the former
// unchanged after omitting that unrelated re-export; do not initialize the UI.
const legacyStructreeSourceFile='src/diagrams/packs/structree.ts';
const legacyStructreeSource=read(legacyStructreeSourceFile);
const nativeCatalogReexport=/export\s*\{structreeProfile,\s*structreeDefinitions\}\s*from\s*'\.\.\/dot-local\/catalog\.js';/;
if(!nativeCatalogReexport.test(legacyStructreeSource))throw Error('Historical Structree module shape changed; review extraction.');
const strippedLegacyStructree=stripTypeScriptTypes(legacyStructreeSource.replace(nativeCatalogReexport,''),{mode:'strip'});
const legacyStructree=await import('data:text/javascript;base64,'+Buffer.from(strippedLegacyStructree).toString('base64'));
compatibilityVocabularies.push({...legacyStructree.legacyStructreeProfile,sourceFile:legacyStructreeSourceFile,status:'compatibility-profile-not-an-additional-canonical-domain'});

const nativeCatalog=JSON.parse(read('src/diagrams/compatibility/dot-local-v1.json'));
// Re-extract the native relation tables from the current registry sources and compare them
// to the frozen catalog. Descriptors are object/array literals, not schema code.
function literalAfter(src,marker,open,close){let at=src.indexOf(marker);if(at<0)throw Error('Missing literal '+marker);at=src.indexOf(open,src.indexOf('=',at));let depth=0,quote=null,escaped=false;for(let i=at;i<src.length;i++){const c=src[i];if(quote){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c===quote)quote=null;continue;}if(c==='"'||c==="'"){quote=c;continue;}if(c===open)depth++;else if(c===close&&--depth===0)return Function('return ('+src.slice(at,i+1)+')')();}throw Error('Unclosed literal');}
const currentRelations = literalAfter(read('src/subsystems/structree/registry.ts'),'const RELATIONS','{','}');
for(const [owner,type] of [['memory','memory'],['progress','work_item'],['tasks','task_queue']])currentRelations[type]=literalAfter(read('src/subsystems/'+owner+'/registry.ts'),'const relations','[',']');
const safeSrc=read('src/subsystems/safe/registry.ts');
for(const def of nativeCatalog.definitions.filter(d=>d.group==='safe')){
 const match=new RegExp('definition\\(\\s*"'+def.name+'"').exec(safeSrc);const nameAt=match?.index??-1;if(nameAt<0)throw Error('No current safe '+def.name);
 const start=safeSrc.indexOf('[',nameAt);const end=safeSrc.indexOf(']',start);const fragment=safeSrc.slice(start,end+1);
 currentRelations[def.name]=[...fragment.matchAll(/relation\("([^"]+)",\s*"([^"]+)",\s*"([^"]+)"(?:,\s*"([^"]+)")?\)/g)].map(([,p,t,k,c])=>({path:p,targetType:t,kind:k,cardinality:c??'one'}));
}
const normalize=a=>a.map(({path,targetType,kind,cardinality})=>({path,targetType,kind,cardinality})).sort((a,b)=>compare(a.path,b.path));
for(const d of nativeCatalog.definitions){if(JSON.stringify(normalize(currentRelations[d.name]??[]))!==JSON.stringify(normalize(d.relations)))throw Error('Native descriptor drift '+d.name);}

const nativeDefinitions=nativeCatalog.definitions.map(d=>({name:d.name,owner:d.group,graphSystem:d.group==='safe'?'dot-local':d.group,sourceKind:'dot-local',sourceFile:'src/subsystems/'+d.group+'/registry.ts',schemaFile:d.schemaPath,directory:d.directory,description:d.description,relations:currentRelations[d.name].map(r=>({...r,sourceType:d.name,edgeId:'rel-'+d.name+'-'+r.path.replace(/[^A-Za-z0-9_-]/g,'-'),portId:'relations.'+r.path}))}));
const nativeCompatibilityAliases=[
 {id:'dot-local',version:'1.0.0',sourceFile:'src/diagrams/compatibility/dot-local-v1.json',definitions:nativeDefinitions},
 {id:'dot-local',version:'1.1.0',sourceFile:'src/diagrams/dot-local/catalog.ts',definitions:nativeDefinitions.filter(d=>d.owner!=='safe')},
].map(({definitions,...p})=>({...p,sourceKind:'dot-local',status:'historical-native-source-profile-aliases',addsCanonicalTypes:0,nodeAliases:definitions.map(d=>({qualifiedType:'dot-local:'+d.name,currentInventoryId:'native:'+d.name,sourceApiType:d.name,owner:d.owner})),note:'Historical native profile pins refer to the same existing source identities; do not add another canonical object or equate them with legacy authored Structree v1 nodes.'}));

const exactFamily={};
function members(family,types){for(const id of types.split(/\s+/).filter(Boolean)){if(exactFamily[id])throw Error('Duplicate family '+id);exactFamily[id]=family;}}
members('organization','archimate4:role archimate4:collaboration archimate4:businessActor archimate4:stakeholder bpmn:participant bpmn:lane dfd:external-entity');
members('behavior','archimate4:service archimate4:process archimate4:function archimate4:event archimate4:valueStream bpmn:process bpmn:task bpmn:sub-process bpmn:call-activity bpmn:start-event bpmn:intermediate-catch-event bpmn:intermediate-throw-event bpmn:boundary-event bpmn:end-event dfd:process');
members('connector','archimate4:andJunction archimate4:orJunction bpmn:exclusive-gateway bpmn:inclusive-gateway bpmn:parallel-gateway bpmn:event-based-gateway bpmn:complex-gateway');
members('asset','archimate4:path archimate4:location archimate4:businessInterface archimate4:product archimate4:applicationComponent archimate4:applicationInterface archimate4:node archimate4:device archimate4:systemSoftware archimate4:technologyInterface archimate4:communicationNetwork archimate4:distributionNetwork archimate4:equipment archimate4:facility archimate4:resource archimate4:capability');
members('information','archimate4:businessObject archimate4:dataObject archimate4:artifact archimate4:material archimate4:meaning bpmn:data-object bpmn:data-store bpmn:message dfd:data-store');
members('intent','archimate4:driver archimate4:goal archimate4:outcome archimate4:principle archimate4:value');
members('requirement','archimate4:requirement');
members('assessment','archimate4:assessment');
members('scope','archimate4:courseOfAction archimate4:workPackage archimate4:deliverable archimate4:plateau wbs:project wbs:phase wbs:deliverable wbs:control-account wbs:work-package wbs:planning-package planning:scope planning:phase estimation:root estimation:section estimation:task');
members('group','archimate4:grouping bpmn:group');
members('annotation','bpmn:text-annotation estimation:note universal:annotation');
members('sizing','estimation:estimate estimation:category estimation:role');
members('coordination','planning:milestone planning:syncpoint dependencies:milestone');
members('concept','mindmap:topic universal:concept');
members('modeled-work','dependencies:task');

const safeAppearance=new Map([...read('src/diagrams/safe-notation.ts').matchAll(/\b(\w+):\s*\{typeLabel:\s*"([^"]+)",\s*family:\s*'([^']+)'/g)].map(([,id,label,family])=>[id,{label,family}]));
const familyFromSafe={scope:'organization',direction:'intent',work:'modeled-work',systems:'asset',coordination:'coordination',discovery:'evidence',assurance:'evidence'};
const safeOverrides={};
function safeMembers(family,types){for(const id of types.split(/\s+/).filter(Boolean))safeOverrides[id]=family;}
safeMembers('scope','portfolioBacklog solutionTrainBacklog artBacklog teamBacklog roadmap outcomeRoadmap release integrationPlan adoptionPlan implementationRoadmap learningPlan coachingPlan minimumViableProduct supplierDeliverable');
safeMembers('behavior','operationalValueStream developmentValueStream continuousDeliveryPipeline deliveryPipelineStage aiInnovationPipeline aiPipelineStage aiWorkflow devOps customerJourney teamActivity safeEvent implementationStep');
safeMembers('requirement','nfr specification complianceRequirement supplierAgreement workAgreement definitionOfDone embeddedPolicy budgetGuardrail');
safeMembers('assessment','risk aiRisk assessment designAlternative');
safeMembers('decision','aiDecision');
safeMembers('information','curatedData context solutionIntent referenceArchitecture systemModel valueStreamMap');
safeMembers('sizing','leanBudget investmentStrategy investmentHorizon');
safeMembers('delivery-intent','epic capability feature story enabler defect improvementAction changeInitiative marketingCampaign');

const nodes=[];
for(const vocab of vocabularies)for(const n of vocab.nodeTypes){const qualifiedType=vocab.id+':'+n.id;const sf=vocab.id==='safe'?safeAppearance.get(n.id):null;const family=exactFamily[qualifiedType]??(vocab.id==='safe'?(safeOverrides[n.id]??familyFromSafe[sf?.family]):undefined);if(!family)throw Error('Unclassified '+qualifiedType);nodes.push({inventoryId:'node:'+qualifiedType,qualifiedType,graphType:qualifiedType,sourceApiType:'node:'+qualifiedType,localTypeId:n.id,owner:vocab.id==='archimate4'?'archimate':vocab.id,systemId:vocab.id,version:vocab.version,sourceKind:'authored-domain',label:n.label,description:n.description??null,semanticFamily:family,familyStatus:'proposed-review-classification',...(sf?{appearanceFamily:sf.family}:{}),sourceFile:vocab.sourceFile,properties:Object.keys(n.properties??{}),...(n.junction?{junction:n.junction}:{}),...(n.special?{special:n.special}:{})});}
const nativeFamilies={project:'scope',project_goal:'intent',prr:'requirement',feature:'delivery-intent',scenario:'delivery-intent',scenario_acceptance_criteria:'requirement',experiment:'evidence',experiment_run:'evidence',adr:'decision',contract:'requirement',interface:'information',entity:'information',unit_test:'test-specification',scenario_test:'test-specification',acceptance_test:'test-specification',memory:'knowledge',work_item:'execution',task_queue:'scope',safe_portfolio:'organization',safe_value_stream:'organization',safe_art:'organization',safe_team:'organization',safe_pi:'coordination',safe_iteration:'coordination',safe_objective:'intent',safe_observation:'evidence',safe_risk:'assessment',safe_assignment:'assignment',safe_capability:'delivery-intent'};
for(const d of nativeDefinitions){const family=nativeFamilies[d.name];if(!family)throw Error('Unclassified native '+d.name);nodes.push({inventoryId:'native:'+d.name,qualifiedType:d.graphSystem+':'+d.name,graphType:d.graphSystem+':'+d.name,sourceApiType:d.name,localTypeId:d.name,owner:d.owner,systemId:d.graphSystem,version:d.owner==='structree'?'2.0.0':null,sourceKind:'dot-local',label:d.name,description:d.description,semanticFamily:family,familyStatus:'proposed-review-classification',sourceFile:d.sourceFile,relations:d.relations,...(d.name==='work_item'?{note:'Queued task is an optional extension on this identity; no separate task node. Source ownership routes to tasks in new managed layout; historical graph system remains progress.'}:{}),...(d.owner==='safe'?{note:'Native SAFe source, distinct from safe:<modeled-type>. Mounted live profile uses historic dot-local source namespace.'}:{})});}
nodes.push({inventoryId:'node:universal:view',qualifiedType:'universal:view',graphType:'universal:view',sourceApiType:'node:universal:view',localTypeId:'view',owner:'objects',systemId:'universal',version:'1.0.0',sourceKind:'authored-reference',label:'View reference',semanticFamily:'view-reference',familyStatus:'proposed-review-classification',sourceFile:'src/diagrams/packs/universal.ts',note:'Stable target identity modelId+viewId; source type view is separately owned by its presentation model. Pointer contains no layout.'});
nodes.push({inventoryId:'derived:universal:relation',qualifiedType:'universal:relation',graphType:'universal:relation',sourceApiType:null,localTypeId:'relation',owner:'backing-relationship-owner',systemId:'universal',version:'1.0.0',sourceKind:'derived-reference',label:'Relationship object',semanticFamily:'relation-reference',familyStatus:'proposed-review-classification',sourceFile:'src/diagrams/packs/universal.ts',note:'Derived pointer by relationshipId; not independently creatable, canonical source remains backing edge or native relation field.'});
const fileReferences=[{inventoryId:'file:memory',referenceScheme:'dot-local://memory/',owner:'memory-files',sourceKind:'isolated-file-reference',semanticFamily:'knowledge',sourceFile:'src/subsystems/memory/files/records.ts'},{inventoryId:'file:progress',referenceScheme:'dot-local://progress/',owner:'progress-files',sourceKind:'isolated-file-reference',semanticFamily:'execution-record',sourceFile:'src/subsystems/progress/files/records.ts'}];
const workIntentTargets=literalAfter(read('src/subsystems/workflows/contracts.ts'),'const INTENT_ROLE_TARGETS','{','}');
const additionalOwnerReferences={workIntent:{sourceType:'work_item',sourceFile:'src/subsystems/workflows/contracts.ts',roles:workIntentTargets,note:'Existing guarded workflow API semantics, not among native registry relationship descriptors or automatically an authored diagram edge.'},taskFields:[{sourceType:'work_item',path:'task.queueId',targetType:'task_queue',cardinality:'one'},{sourceType:'work_item',path:'task.requiresToFinish',targetType:'work_item',cardinality:'many'},{sourceType:'work_item',path:'task.relatesTo',targetType:'work_item',cardinality:'many'}],taskSourceFile:'src/subsystems/tasks/contracts.ts',knowledgeGraph:{sourceTypes:nativeDefinitions.map(d=>d.name),path:'knowledgeGraph.relations',target:'canonical object reference including qualified domain source type; owner/schema resolution still required',note:'Authored extensible relationType strings; not a fixed native predicate set.'}};
const manifest={baseline:'c376b90064efc0c0d5f8986eab89380c0badf4b4',generatedFrom:'Direct Node import of current source vocabulary descriptors; historical Structree v1 descriptor read unchanged without its unrelated native-catalog re-export; native relation descriptors independently re-extracted from current registry literals and compared with frozen source catalog.',nativeDescriptorVerification:'all-29-current-definitions-match',vocabularies,compatibilityVocabularies,nativeCompatibilityAliases,nativeDefinitions,additionalOwnerReferences,specialPointerTypes:nodes.filter(n=>n.semanticFamily.endsWith('reference')),universalCompositionRule:{sourceFile:'src/diagrams/composition.ts',source:'All composed node types for generic kinds; only universal:annotation for annotates',target:'All composed node types',note:'Owner validation, special reference constraints and guard policies still apply. Base universal descriptor alone understates cross-system endpoints.'}};
const inventory={baseline:manifest.baseline,counts:{canonicalGraphTypes:nodes.length,modeledVocabularyTypes:vocabularies.reduce((s,v)=>s+v.nodeTypes.length,0),specialPointerTypes:2,nativeTypes:nativeDefinitions.length,isolatedFileReferenceFamilies:fileReferences.length,compatibilityProfileNodeTypes:compatibilityVocabularies.reduce((s,v)=>s+v.nodeTypes.length,0),nativeCompatibilityProfileAliases:nativeCompatibilityAliases.length,nativeCompatibilityNodeAliasEntries:nativeCompatibilityAliases.reduce((s,p)=>s+p.nodeAliases.length,0)},nodes:nodes.sort((a,b)=>compare(a.inventoryId,b.inventoryId)),fileReferences,compatibilityProfiles:compatibilityVocabularies.map(v=>({id:v.id,version:v.version,sourceKind:'legacy-authored-domain',sourceFile:v.sourceFile,nodeTypes:v.nodeTypes.map(n=>({compatibilityKey:v.id+'@'+v.version+':'+n.id,qualifiedType:v.id+':'+n.id,label:n.label})),note:v.id==='structree'?'Historical authored Structree v1 diagram concepts, distinct from native Structree v2 records even when local names match. Omitted from current canonical pair denominator.':'Historical modeled SAFe profile spelling; omitted from canonical pair denominator. Maps into unified safe profile only through explicit compatibility rules.'})),nativeCompatibilityAliases,limitations:['Semantic-family assignments are proposed review groupings, not formal native language endpoint constraints.','Exact domain endpoint predicates are in vocabulary-inventory.json; runtime topology/scope/property guards remain separate.','File references are not automatically graph copies; they are outside the canonical graph-type pair denominator.','Saved view source objects and universal:view pointers address the same presentation target through different API layers; do not count a second independent design asset.','Qualified spelling without profile version and sourceKind cannot distinguish legacy authored structree:feature from a current native Structree feature.']};

const ownerFieldSemantics={
  meaning:'owner, source_owner and target_owner classify the logical vocabulary or native registry. They are not a universal filesystem directory, public API selection or write-authority map.',
  routing:'Resolve the actual canonical source and its current writer through domainSourceOwner or the native source service; retain checksum, workflow and receipt guards. A rendered occurrence never owns its source.',
  sourceFiles:['src/subsystems/domain-objects/storage.ts','src/app/structree-object-service.ts'],
  exceptions:[
    {inventoryId:'node:universal:annotation',logicalOwner:'universal',currentDomainOwner:'annotations',note:'Special annotation routing takes precedence over its universal vocabulary classification.'},
    {inventoryId:'node:universal:concept',logicalOwner:'universal',currentDomainOwner:'objects',note:'Universal concept falls back to the shared object owner.'},
    {inventoryId:'native:work_item',logicalOwner:'progress',publicSubsystem:'tasks',note:'Managed work uses the task source service/layout; graph and native registry classification retain progress. Resolve the actual source rather than deriving a path from owner.'},
  ],
};
manifest.bpmnPropertyReferences=bpmnReferencePolicy;
manifest.ownerFieldSemantics=ownerFieldSemantics;
inventory.ownerFieldSemantics=ownerFieldSemantics;
inventory.bpmnPropertyReferenceCounts=bpmnReferencePolicy.counts;
inventory.limitations.push('Owner fields are logical vocabulary/registry classifications, not a universal filesystem authority map; resolve actual source routing, including shared annotations/concepts and managed work.');
for(const n of nodes){
  const refs=bpmnNodeReferences.filter(r=>r.ownerType===n.qualifiedType);
  if(refs.length)n.existingPropertyReferences=refs.map(({referencePath,path,targetTypes,role})=>({referencePath,path,targetTypes,role}));
  const exception=ownerFieldSemantics.exceptions.find(e=>e.inventoryId===n.inventoryId);
  if(exception)n.sourceRoutingNote=exception;
  if(n.qualifiedType==='bpmn:participant')n.groupingPolicy={presentationRole:'pool-background-container',semanticRole:'BPMN participant scope',membershipSource:'Declared participantId or unambiguous resolved process/lane/attached-activity scope; participant.processId represents a process.',contextPolicy:'Foreign or explicitly non-participating context uses proposed context-member-of, never a BPMN participant field.',status:'presentation-and-membership-UX-proposal;source-fields-exist'};
  if(n.qualifiedType==='bpmn:lane')n.groupingPolicy={presentationRole:'lane-background-container',semanticRole:'BPMN responsibility partition',membershipSource:'Declared laneId; current boundary attachment does not inherit laneId.',status:'presentation-and-membership-UX-proposal;source-fields-exist'};
  if(n.semanticFamily==='group')n.groupingPolicy={presentationRole:'group-background-container',semanticRole:'Explicitly distinguish non-owning collection membership from the language-specific grouping meaning.',membershipSource:'Project an owner relation only when it owns the selected meaning; otherwise use one proposed canonical collection relation.',status:'proposal;geometry-and-arbitrary-links-do-not-author-membership'};
}

const checks = {
  C01: 'Resolve canonical source identity, workspace/model scope, source availability and the actually mounted profile/version. Type-pair availability does not prove an endpoint instance is available.',
  C02: 'Validate the full owner schema, relationship properties and guards. Reject stale source/model checksums; use the existing owner writer and receipt recovery path.',
  C03: 'Evaluate self-link/parallel-link limits, incoming/outgoing cardinality, topology and scope rules for the chosen relationship against the actual objects. A type diagonal is not a self-link.',
  C04: 'An informational universal link has no implicit lifecycle, queue, scheduling, estimation-rollup, ownership, approval or verification effect. Custom requires its authored verb.',
  C05: 'An is-the-same assertion requires distinct endpoints and a deliberate same-thing judgment; do not infer it from labels, family, visual overlap or a correspondence. Merge is a separate guarded operation.',
  C06: 'Resolve a view reference by modelId+viewId, including target availability and actual current view type/profile; preserve its immutable canonical address and avoid implicit membership propagation.',
  C07: 'Resolve a relation pointer to its existing backing edge/native slot and owner. No independent pointer source mutation; retain missing-source diagnostics and bound reference traversal.',
  C08: 'ArchiMate junctions retain incident-type consistency and effective endpoint checks. Generic bridges do not turn junctions into cross-language Boolean operators or establish formal ArchiMate conformance.',
  C09: 'For BPMN validate process/participant/lane scope, event/gateway/sequence/message-flow constraints and exact instance properties. Bridges do not turn BPMN control flow into task or calendar dependencies.',
  C10: 'For Planning validate complete queued work-item identity, one canonical date window, dates/lag, acyclic constraints and evidence-bound readiness. Generic bridges do not schedule other node types.',
  C11: 'For Estimation validate one-parent acyclic parent-of structure, O<=M<=P and units; only explicit estimate contributions roll up. Cross-links never add points.',
  C12: 'For WBS validate permitted decomposition pairs, one parent and acyclic hierarchy. Scope decomposition does not imply temporal dependency or native task parentage.',
  C13: 'For DFD validate the process endpoint rule and required payload label. A data-flow arrow is not execution or control order.',
  C14: 'For native records use the owner relation/intent/task workflow with its role/target, checksum, claim, queue and lifecycle guards. A projection is not a new writer.',
  C15: 'For a curated bridge confirm the exact authored purpose, granularity, scope/state, direction and target revision. Similar types only nominate a candidate; no automatic equivalence or truth inference.',
  C16: 'For grouping, view embedding and intersecting shapes keep geometry, display order and occurrences separate from authoritative membership and ownership.',
  C17: 'A whole design scope/view commitment needs explicit members or a versioned scope snapshot/live-scope policy. Display/query changes produce reviewable drift rather than silent commitment expansion.',
  C18: 'Verification links identify planned/specification coverage. Passing observations need the exact criterion/target revision, procedure, evidence and limits; completion is not acceptance.',
  C19: 'Estimation correspondence must declare change scope, distinct contribution IDs and unknown coverage. SP, hours, currency, WSJF and calendar duration are separate quantities.',
  C20: 'Representation correspondence is symmetric only by declared policy and never transitively inferred; preserve independent owners and use existing native display before creating modeled twins.',
  C21: 'Native knowledgeGraph relation strings and structured memory assertions remain authored extension mechanisms; predicate spelling alone does not declare a catalog rule or operational behavior.',
  C22: 'Disambiguate a visual group from organization, semantic collection, decomposition and query result. No linking, collapsing, intersection or containment geometry implicitly connects every member.',
  C23: 'Junctions, gateways, annotations, grouping and reference objects are excluded from a default implementation-gap denominator. An explicit selected scope may opt into work about their behavior or meaning; a family rule never creates such work automatically.',
  C24: 'BPMN property references exist only on owners declaring that exact field and resolve to eligible current-version BPMN entities in the model context. Participant processId allows only top-level process; validate event message kinds and boundary attachment. calledProcessId, activityId and messageId are invocation, attachment and payload references, not containment. A message-flow payload belongs to the backing relationship, not its derived pointer.',
  C25: 'Derive member-of from the authoritative BPMN scope field or an explicit bounded resolver path, with direct/inherited/inferred status and source provenance. Reject cycles/conflicts and preserve multi-pool ambiguity. Do not materialize a second editable membership edge, flatten a subprocess, infer boundary-event lane membership, or reparent an attached boundary event independently. Add/Remove/Move must prepare a consistent domain-field edit and revalidate affected flows; removing one field may leave inherited membership.',
  C26: 'Explicit collection/context membership has one authoritative relation where no owner slot owns that meaning, with a declared membership kind and derived inverse only. Foreign context grouped with a pool never acquires BPMN process membership; do not write participantId on a foreign type. For Add/Remove/Move or highlighted drop, preserve identity, reject self/cyclic grouping per policy, and require an explicit grouping action. Ordinary links and geometry overlap only affect rendering, never membership.',
};
const rule = (id, label, predicate, source, target, when, instanceChecks = ['C15'], extra={}) =>
  ({id,label,predicate,status:'proposed-candidate-only',source,target,when,instanceChecks,...extra});
const ids = (...types) => ({types});
const domainTargets = {systems:['archimate4','bpmn','dfd','safe'],families:['asset','behavior','information','requirement','delivery-intent','connector']};
const rules = [
  rule('BR01','Work implements a modeled design target','work-intent:implements',ids('native:work_item'),domainTargets,'The work outcome deliberately implements or changes this exact design object. Extend the existing canonical work-intent target contract; do not add a competing editable implementation fact.', ['C14','C15']),
  rule('BR02','Work investigates a design uncertainty','work-intent:investigates',ids('native:work_item'),{systems:['archimate4','bpmn','dfd','safe','wbs'],families:['asset','behavior','information','requirement','assessment','decision','connector','scope','group']},'The work is an investigation about the selected design concept, not a declaration that the concept is implemented.', ['C14','C15']),
  rule('BR03','Work verifies a modeled design target','work-intent:verifies',ids('native:work_item'),domainTargets,'Verification work names the target and a measurable criterion. Extend existing intent targeting and retain separate observations.', ['C14','C15','C18']),
  rule('BR04','Work implements a connector or native relation','work-intent:implements',ids('native:work_item'),ids('derived:universal:relation'),'The desired change concerns the interaction or relation itself, such as implementing an interface connection.', ['C07','C14','C15']),
  rule('BR05','Work verifies a connector or native relation','work-intent:verifies',ids('native:work_item'),ids('derived:universal:relation'),'The expected result constrains the actual interaction/relation, not merely its two endpoints.', ['C07','C14','C15','C18']),
  rule('BR06','Work fulfills a declared delivery package','work-intent:implements',ids('native:work_item'),ids('node:wbs:work-package','node:wbs:deliverable','node:archimate4:workPackage','node:archimate4:deliverable'),'The package/deliverable has a defined scope and the work item explicitly covers a slice of it. Prefer this authoritative work intent over a second inverse fulfillment source.', ['C14','C15','C17']),
  rule('BR07','Detailed process refines architecture behavior','bridge:refines',ids('node:bpmn:process','node:bpmn:sub-process','node:bpmn:call-activity','node:dfd:process'),ids('node:archimate4:process','node:archimate4:function'),'The detailed process describes part or all of the higher-level behavior with compatible scope and architecture state.', ['C09','C13','C15','C20']),
  rule('BR08','BPMN service activity uses architecture service','bridge:uses-service',ids('node:bpmn:task','node:bpmn:call-activity'),ids('node:archimate4:service'),'The activity really invokes the service; inspect taskKind and process scope. A matching activity label is insufficient.', ['C09','C15']),
  rule('BR09','Logical information has a cross-notation representation','bridge:corresponds-to',ids('node:bpmn:data-object','node:bpmn:data-store','node:bpmn:message','node:dfd:data-store'),ids('node:archimate4:businessObject','node:archimate4:dataObject','native:entity'),'The endpoints describe the same information concern at declared granularities. Preserve the difference between content, store, payload and implementation.', ['C15','C20']),
  rule('BR10','Native interface specifies a modeled interface','bridge:specifies',ids('native:interface'),ids('node:archimate4:applicationInterface','node:archimate4:businessInterface','node:archimate4:technologyInterface','node:safe:systemInterface'),'The native interface record specifies the selected modeled interface at the same scope and version.', ['C14','C15']),
  rule('BR11','Native entity specifies modeled information','bridge:specifies',ids('native:entity'),ids('node:archimate4:dataObject','node:archimate4:businessObject','node:bpmn:data-object','node:bpmn:message','node:dfd:data-store'),'The entity schema/definition intentionally describes this payload or stored information; content and storage identity remain distinct.', ['C14','C15']),
  rule('BR12','Contract constrains an interaction','bridge:constrains',ids('native:contract','native:interface'),ids('derived:universal:relation'),'The contract constrains this exact interface/data/message relation, particularly when several distinct flows have the same endpoints.', ['C07','C14','C15']),
  rule('BR13','Requirement specifies modeled design','bridge:specifies',ids('native:prr','native:scenario_acceptance_criteria'),{systems:['archimate4','bpmn','dfd','safe'],families:['asset','behavior','information','connector']},'An explicit requirement or criterion prescribes an observable property of this design target.', ['C14','C15','C18']),
  rule('BR14','Design is governed by a native decision','bridge:governed-by',{systems:['archimate4','bpmn','dfd','wbs','safe'],families:['asset','behavior','information','scope','connector','delivery-intent']},ids('native:adr'),'The decision applies to this exact design object and state; retain the ADR status and rationale.', ['C14','C15']),
  rule('BR15','Relation is governed by a native decision','bridge:governed-by',ids('derived:universal:relation'),ids('native:adr'),'The decision selects or constrains this interaction rather than every relation touching its endpoints.', ['C07','C14','C15']),
  rule('BR16','Estimation sizes canonical delivery work','bridge:estimates',ids('node:estimation:task','node:estimation:estimate'),ids('native:work_item','native:feature','native:scenario','native:safe_capability'),'The sizing item/contribution names the estimated work scope and scenario. It does not create an execution task or change the estimate tree.', ['C11','C15','C19']),
  rule('BR17','Estimation sizes a design change','bridge:estimates',ids('node:estimation:task','node:estimation:estimate'),{systems:['archimate4','bpmn','dfd','wbs','safe'],families:['asset','behavior','information','scope','delivery-intent','connector']},'The estimate concerns creating/changing the target under an explicit scope; it is not an intrinsic numerical property of the object.', ['C11','C15','C17','C19']),
  rule('BR18','Estimation sizes an interaction change','bridge:estimates',ids('node:estimation:task','node:estimation:estimate'),ids('derived:universal:relation'),'The change scope concerns the backed relation, with contribution identity counted once.', ['C07','C11','C15','C19']),
  rule('BR19','WBS phase corresponds to schedule phase','bridge:corresponds-to',ids('node:wbs:phase'),ids('node:planning:phase'),'The scope phase and calendar grouping intentionally describe aligned phases; neither hierarchy or date owner is overwritten.', ['C10','C12','C15','C20']),
  rule('BR20','WBS and architecture packages correspond','bridge:corresponds-to',ids('node:wbs:work-package','node:wbs:planning-package'),ids('node:archimate4:workPackage'),'The authored work scope and planning horizon justify correspondence. A future planning package is not executable task detail.', ['C12','C15','C20']),
  rule('BR21','WBS and architecture deliverables correspond','bridge:corresponds-to',ids('node:wbs:deliverable'),ids('node:archimate4:deliverable'),'Both concepts describe the same intended result in the reviewed scope, while retaining independent notation contracts.', ['C12','C15','C20']),
  rule('BR22','Dependency sketch maps to executable work','bridge:corresponds-to',ids('node:dependencies:task'),ids('native:work_item'),'A reviewed sketch item has an exact canonical execution-work counterpart; use reuse/promotion review and never copy status automatically.', ['C14','C15','C20']),
  rule('BR23','Dependency sketch milestone maps to schedule milestone','bridge:corresponds-to',ids('node:dependencies:milestone'),ids('node:planning:milestone'),'The sketch and calendar marker deliberately refer to the same coordination point. Dependency direction and lag still need explicit selection.', ['C10','C15','C20']),
  rule('BR24','Topic is refined into a typed record','bridge:refines',{families:['delivery-intent','requirement','decision'],systems:['structree','archimate4','safe']},ids('node:mindmap:topic','node:universal:concept'),'The typed record is a reviewed refinement of this retained discovery topic; keep provenance and use an explicit promotion workflow.', ['C14','C15','C20']),
  rule('BR25','Risk concerns an architecture object or relation','bridge:concerns',ids('native:safe_risk','node:safe:risk','node:safe:aiRisk'),{systems:['archimate4','bpmn','dfd','universal'],families:['asset','behavior','information','connector','relation-reference']},'The risk statement identifies this exact exposure; native mitigation work and authored risk disposition stay with the risk owner.', ['C15']),
  rule('BR26','Test specification covers a modeled target','bridge:verifies-specification',{families:['test-specification'],sourceKinds:['dot-local']},{systems:['archimate4','bpmn','dfd'],families:['asset','behavior','information','connector']},'The test specification describes verification of the target. An execution observation is separate and revision-bound.', ['C14','C15','C18']),
  rule('BR27','Test specification covers an interaction','bridge:verifies-specification',{families:['test-specification'],sourceKinds:['dot-local']},ids('derived:universal:relation'),'The test specification exercises a property of the backed interaction.', ['C07','C14','C15','C18']),
  rule('BR28','Object uses a typed view as context','bridge:uses-view',{},ids('node:universal:view'),'The target view is intentionally the navigation/read-only embedded explanation of this source. This link does not assert work coverage of its members.', ['C06','C15','C16','C17']),
  rule('BR29','Native planning interval contextualizes schedule scope','bridge:planning-context',ids('native:safe_pi','native:safe_iteration'),ids('node:planning:scope','node:planning:phase'),'The schedule scope intentionally falls within this planning interval. Resolve disagreements without silently copying dates or ownership.', ['C10','C14','C15']),
  rule('BR30','Native delivery concept has a retained modeled correspondence','bridge:corresponds-to',{}, {},'Both records intentionally persist for different purposes; prefer rendering/reusing the native source before adding a modeled twin. Exact current instance qualifications decide the correspondence.', ['C14','C15','C20'],{pairs:[
    ['native:safe_portfolio','node:safe:portfolio'],['native:safe_art','node:safe:art'],['native:safe_team','node:safe:agileTeam'],['native:safe_pi','node:safe:pi'],['native:safe_iteration','node:safe:iteration'],['native:safe_capability','node:safe:capability'],['native:safe_risk','node:safe:risk'],['native:safe_value_stream','node:safe:developmentValueStream'],['native:safe_value_stream','node:safe:operationalValueStream'],['native:safe_objective','node:safe:piObjective'],['native:safe_objective','node:safe:keyResult'],['native:safe_objective','node:safe:portfolioOutcome'],['native:safe_objective','node:safe:artOutcome'],['native:safe_objective','node:safe:piOutcome'],['native:safe_objective','node:safe:teamOutcome'],['native:feature','node:safe:feature'],['native:work_item','node:safe:story'],['native:work_item','node:safe:enabler'],['native:work_item','node:safe:defect']
  ]}),
  rule('BR31','Delivery scope enables an architecture capability','bridge:enables',ids('native:work_item','native:safe_capability','node:safe:capability'),ids('node:archimate4:capability'),'The delivery work/capability contributes the change needed for this organizational or system ability. The two capability meanings remain different and enabled does not mean measured as achieved.', ['C14','C15']),
  rule('BR32','Planning scope plans delivery of explicit scope','bridge:plans-delivery-of',ids('node:planning:scope','node:planning:phase'),ids('native:project','native:feature','node:wbs:project','node:wbs:phase','node:wbs:deliverable','node:wbs:work-package','node:wbs:planning-package','node:archimate4:workPackage','node:archimate4:deliverable','node:archimate4:plateau','node:archimate4:grouping','node:safe:epic','node:safe:capability','node:safe:feature','node:safe:release'),'This schedule grouping intentionally plans a reviewed delivery scope or transition. Bind exact members/revisions where scope is dynamic; only canonical queued tasks receive actual planning schedules.', ['C10','C14','C15','C17','C22']),
  rule('BR33','Estimation root or section defines the estimated scope','bridge:estimates',ids('node:estimation:root','node:estimation:section'),ids('native:project','native:feature','native:scenario','native:work_item','native:safe_capability','node:wbs:project','node:wbs:phase','node:wbs:deliverable','node:wbs:work-package','node:wbs:planning-package','node:archimate4:workPackage','node:archimate4:deliverable','node:archimate4:applicationComponent','node:planning:scope'),'The root/section defines the scope of its estimate subtree. This scope link contributes no points; only canonical estimate descendants count, once per declared rollup scope.', ['C11','C15','C17','C19']),
  rule('BR34','BPMN behavior corresponds to a data transformation','bridge:corresponds-to',ids('node:bpmn:process','node:bpmn:task','node:bpmn:sub-process','node:bpmn:call-activity'),ids('node:dfd:process'),'The BPMN activity/process and DFD transformation describe related behavioral aspects at declared boundaries. Control, message and data-flow edges are not equated.', ['C09','C13','C15','C20']),
  rule('BR35','Native requirement or goal corresponds to architecture intent','bridge:corresponds-to',{}, {},'The native record and architecture concept describe comparable intent in a declared scope/state. Preserve agreement status, normative text and independent source ownership.', ['C14','C15','C20'],{pairs:[['native:prr','node:archimate4:requirement'],['native:project_goal','node:archimate4:goal']]}),
  rule('BR36','Participant or boundary entity corresponds to architecture responsibility','bridge:corresponds-to',{}, {},'Review whether the endpoint means an actual actor, a responsibility role, a collaboration or an external application at the selected boundary. Similar names and lane placement alone do not establish correspondence.', ['C09','C13','C15','C20'],{pairs:[['node:bpmn:participant','node:archimate4:businessActor'],['node:bpmn:participant','node:archimate4:role'],['node:bpmn:lane','node:archimate4:role'],['node:dfd:external-entity','node:archimate4:businessActor'],['node:dfd:external-entity','node:archimate4:applicationComponent'],['native:safe_team','node:archimate4:collaboration']]}),
  rule('BR37','Delivery objective or outcome corresponds to architecture intent','bridge:corresponds-to',{}, {},'The authored objective kind, scope and measurement semantics justify this correspondence. An objective target, outcome observation and achieved architecture state remain different facts.', ['C14','C15','C20'],{pairs:[['native:safe_objective','node:archimate4:goal'],['native:safe_objective','node:archimate4:outcome'],['node:safe:objective','node:archimate4:goal'],['node:safe:piObjective','node:archimate4:goal'],['node:safe:portfolioOutcome','node:archimate4:outcome'],['node:safe:artOutcome','node:archimate4:outcome'],['node:safe:piOutcome','node:archimate4:outcome'],['node:safe:teamOutcome','node:archimate4:outcome']]}),
  rule('BR38','Delivery item contributes to a stated outcome','bridge:contributes-to',ids('native:work_item','native:feature','native:safe_capability','node:safe:feature','node:safe:capability','node:safe:enabler','node:safe:story'),ids('native:safe_objective','node:archimate4:goal','node:archimate4:outcome','node:safe:objective','node:safe:piObjective','node:safe:portfolioOutcome','node:safe:artOutcome','node:safe:piOutcome','node:safe:teamOutcome'),'Prefer the existing native objective/goal/assignment relation where it owns this meaning and expose the inverse for navigation. Add a bridge only for otherwise unsupported targets; contribution is not proof of achieved business value.', ['C14','C15']),
  rule('BR39','BPMN scope is readable from child to its pool or container','member-of',{}, {},'Offer a normalized child-to-container read for actual process, participant and lane scope. Retain the source field or bounded resolver path, scope axis and direct/inherited/inferred status; inverse contains is a read of the same fact. Source fields and scope resolution exist today; this normalized projection and grouping UX are proposed.', ['C09','C16','C22','C24','C25'],{pairs:bpmnMemberPairs,mechanism:'derived-owner-backed-membership',membershipKind:'bpmn-scope',inverseRead:'contains',writePolicy:'Patch the authoritative BPMN fields with scope-aware Add/Remove/Move; never author a competing member-of edge.'}),
  rule('BR40','Explicit collection groups selected reusable objects','member-of',{},ids('node:archimate4:grouping','node:bpmn:group'),'The user deliberately adds the source to a non-owning reading/analysis collection. When an existing domain relation owns this exact meaning, project it with provenance; otherwise author one canonical collection membership. Do not equate every ArchiMate composition/aggregation or BPMN group overlap with this collection meaning.', ['C15','C16','C22','C26'],{mechanism:'owner-projection-or-single-canonical-collection-relation',membershipKind:'non-owning-collection',inverseRead:'contains',writePolicy:'One explicit Add/Remove/Move or highlighted drop action; preserve domain grouping semantics and do not duplicate authoritative membership.'}),
  rule('BR41','Non-participating context is deliberately grouped with a pool','context-member-of',{excludeTypes:[...bpmnScopeOwnerIds,'node:bpmn:participant']},ids('node:bpmn:participant'),'A foreign work item, view/relation reference or other explicitly non-participating context is intentionally grouped with this pool. This is context collection membership, not BPMN execution/process scope. For a represented BPMN process prefer the existing participant.processId reference; scope-capable BPMN elements use owner-backed scope membership instead.', ['C09','C15','C16','C22','C24','C26'],{mechanism:'single-canonical-context-membership',membershipKind:'context-only',inverseRead:'contains',writePolicy:'Author one context relation and preserve its kind in shared membership reads; never add BPMN scope properties to a foreign node.'}),
];
for(const r of rules){
  if(r.predicate==='bridge:corresponds-to')r.symmetricCandidate=true;
  if(r.target.families?.includes('connector') || r.id==='BR28')r.specialTargetPolicy='Explicit scope selection only for connectors/reference objects; excluded from automatic implementation-gap denominators.';
}
for(const n of nodes)n.implementationTargetPolicy=['connector','annotation','group','view-reference','relation-reference'].includes(n.semanticFamily)?'explicit-selected-scope-only;excluded-from-default-gap-denominator':'depends-on-reviewed-scope-and-question';

const nodeById=new Map(nodes.map(n=>[n.inventoryId,n]));
const nodeByQualified=new Map(nodes.map(n=>[n.qualifiedType,n]));
if(nodeById.size!==nodes.length || nodeByQualified.size!==nodes.length)throw Error('Duplicate canonical type identity');
const assert=(condition,message)=>{if(!condition)throw Error(message);};
const ruleMap=new Map(rules.map(r=>[r.id,r]));
assert(ruleMap.size===rules.length,'Duplicate rule ID');
const families=new Set(nodes.map(n=>n.semanticFamily));
const systems=new Set(nodes.map(n=>n.systemId));
const kinds=new Set(nodes.map(n=>n.sourceKind));
for(const r of rules){
  for(const s of [r.source,r.target]){
    for(const id of s.types??[])assert(nodeById.has(id),'Unknown rule type '+r.id+': '+id);
    for(const id of s.excludeTypes??[])assert(nodeById.has(id),'Unknown excluded rule type '+r.id+': '+id);
    for(const f of s.families??[])assert(families.has(f),'Unknown rule family '+r.id+': '+f);
    for(const sy of s.systems??[])assert(systems.has(sy),'Unknown rule system '+r.id+': '+sy);
    for(const k of s.sourceKinds??[])assert(kinds.has(k),'Unknown rule source kind '+r.id+': '+k);
  }
  for(const pair of r.pairs??[])for(const id of pair)assert(nodeById.has(id),'Unknown explicit pair '+r.id+': '+id);
  for(const c of r.instanceChecks)assert(checks[c],'Unknown check '+c);
}
const matchSelector=(n,s)=>(!s.types||s.types.includes(n.inventoryId))&&(!s.excludeTypes||!s.excludeTypes.includes(n.inventoryId))&&(!s.families||s.families.includes(n.semanticFamily))&&(!s.systems||s.systems.includes(n.systemId))&&(!s.sourceKinds||s.sourceKinds.includes(n.sourceKind));
const matchForward=(s,t,r)=>r.pairs?r.pairs.some(([a,b])=>s.inventoryId===a&&t.inventoryId===b):matchSelector(s,r.source)&&matchSelector(t,r.target);
const matchRule=(s,t,r)=>matchForward(s,t,r)||(r.symmetricCandidate===true&&matchForward(t,s,r));
const pairKey=(a,b)=>a+'\u0000'+b;
const domainPairs=new Map(),nativePairs=new Map(),ownerPairs=new Map(),propertyPairs=new Map(),backingPropertyPairs=new Map();
function add(map,s,t,value){const k=pairKey(s,t);if(!map.has(k))map.set(k,new Set());map.get(k).add(value);}
const domainEdgeById=new Map();
for(const v of vocabularies){
  if(v.id==='universal')continue;
  for(const e of v.edgeTypes){
    const relationId=v.id+':'+e.id;domainEdgeById.set(relationId,{...e,vocabulary:v});
    // Explicit ordered pairs always take precedence over the domain/range sets.
    const connections=e.connections??e.sources.flatMap(source=>e.targets.map(target=>({source,target})));
    for(const p of connections){const sq=p.source.includes(':')?p.source:v.id+':'+p.source;const tq=p.target.includes(':')?p.target:v.id+':'+p.target;const s=nodeByQualified.get(sq),t=nodeByQualified.get(tq);assert(s&&t,'Unresolved descriptor endpoint '+relationId+': '+sq+' -> '+tq);add(domainPairs,s.inventoryId,t.inventoryId,relationId);}
  }
}
for(const d of nativeDefinitions)for(const e of d.relations){assert(nodeById.has('native:'+e.targetType),'Unknown native target '+e.targetType);add(nativePairs,'native:'+d.name,'native:'+e.targetType,d.graphSystem+':'+e.edgeId);}
for(const [role,targets]of Object.entries(workIntentTargets))for(const target of targets)add(ownerPairs,'native:work_item','native:'+target,'work_item.intentRefs[role='+role+']');
for(const e of additionalOwnerReferences.taskFields)add(ownerPairs,'native:'+e.sourceType,'native:'+e.targetType,e.sourceType+'.'+e.path);
add(ownerPairs,'native:work_item','native:work_item','work_item.relations.dependsOn[task-kind=is-blocked-by]');
for(const r of bpmnNodeReferences)for(const target of r.targetTypes){
  assert(nodeByQualified.has(r.ownerType)&&nodeByQualified.has(target),'Unresolved BPMN property endpoint '+r.referencePath);
  add(propertyPairs,'node:'+r.ownerType,'node:'+target,r.referencePath);
}
for(const r of bpmnRelationshipReferences)for(const target of r.targetTypes){
  assert(nodeByQualified.has(target),'Unresolved BPMN relationship property target '+r.referencePath);
  add(backingPropertyPairs,'derived:universal:relation','node:'+target,'backing[edge:'+r.ownerType+'].'+r.path);
}

const pairRules={schema:'dot-local-cross-subsystem-pair-policy/v1',baseline:manifest.baseline,status:'design-proposal-not-a-runtime-policy',defaultDisposition:'No curated semantic recommendation beyond explicit context; generic technical admissibility is not a recommendation.',selectorSemantics:'Every selector property is conjunctive; values within a property are alternatives. An explicit pairs array overrides source/target selectors and is never expanded as a Cartesian product. symmetricCandidate explicitly permits the reversed candidate pair; only correspondence rules use it, without transitivity or identity inference.',candidateNotTruth:'A matching rule nominates a conditional relationship for review; it does not assert the relation, prove its meaning, create edges or execute a workflow.',rules,instanceChecks:checks,identityPolicies:{sameType:'Reuse the same canonical source instance across views; distinct instances of this type remain distinct. Equality of type/name is not equivalence.',crossType:'Keep both canonical source types/owners. A correspondence/refinement is considered only when an explicit rule and instance evidence justify it; never infer equivalence.',pointer:'Reuse by the exact target address/backing relationship identity. A view/relation pointer is not a clone of its target and cannot be arbitrarily retargeted.'},existingUniversalPolicy:{context:['universal:relates','universal:custom'],prerequisite:'universal:depends-on is technically available for composed endpoints but requires an authored prerequisite meaning; no workflow/schedule side effect.',identity:'universal:is-the-same is technically available only as an explicit identity assertion between distinct instances; it is not contextual linking and is never proposed by a family rule.',annotation:'universal:annotates source must be universal:annotation; targets can be any composed node type, including special references.',sourceFiles:['src/subsystems/base/universal.ts','src/diagrams/packs/universal.ts','src/diagrams/composition.ts']},extensions:{nativeKnowledgeGraph:'Native knowledgeGraph.relations supports owner-validated authored relationType strings; not a fixed typed predicate inventory.',structuredMemory:'Structured memory assertions can reference canonical objects with authored predicates and evidence; they do not create a runtime vocabulary rule.'}};
pairRules.selectorSemantics+=' excludeTypes rejects the listed canonical types after other selector criteria; it never broadens a source-language endpoint contract.';
pairRules.existingBpmnPropertyReferencePolicy={inventory:'vocabulary-inventory.json#bpmnPropertyReferences',nodeColumn:'existing_domain_property_reference_paths',backingRelationshipColumn:'existing_backing_relationship_reference_paths',meaning:'These fields already exist, but their normalized graph/query projections are proposed. Backing-relationship entries apply only when the derived pointer resolves to that exact relationship type; they do not make the pointer writable.'};
pairRules.ownerFieldSemantics=ownerFieldSemantics;
pairRules.membershipInterface={
  status:'proposed-shared-read-and-guarded-grouping-UX;not-current-runtime-predicates',
  direction:'child/member -> group/pool/container; inverse contains is derived from the same authoritative fact',
  preservedFields:['memberReference','containerReference','membershipKind','scopeAxis','directInheritedOrInferred','sourceOwner','sourceReference','sourcePathOrBoundedDerivation','sourceRevision','editRoute'],
  membershipKinds:['bpmn-scope','non-owning-collection','context-only'],
  poolBehavior:'Pool/participant occurrences behave as group backgrounds; linked intersecting nodes paint above them. Ordinary relations and overlap do not create any membership kind.',
  edits:'Common Add/Remove/Move controls or an explicit highlighted drop route BPMN membership to its authoritative source fields. For a collection/context without such an owner slot, write one canonical relation. Derived membership and inverse contains are never independent writers.',
  inheritance:'Show the reason for inherited scope before editing. A remove action cannot simply delete a nonexistent direct field, and a move cannot silently flatten a subprocess or detach/reparent a boundary event.',
  nonMembershipReferences:['participant.processId represents its top-level process','boundary-event.activityId attaches to an activity','call-activity.calledProcessId invokes a process','event/message-flow.messageId identifies payload'],
};

const get=(map,s,t)=>[...(map.get(pairKey(s.inventoryId,t.inventoryId))??[])].sort(compare);
function pairChecks(s,t,domain,native,owner,properties,backingProperties,candidates){
  const c=new Set(['C01','C02','C03','C04','C05']);
  if(s.sourceKind==='dot-local'||t.sourceKind==='dot-local'||native.length||owner.length)c.add('C14');
  if(s.semanticFamily==='view-reference'||t.semanticFamily==='view-reference'){c.add('C06');c.add('C16');}
  if(s.semanticFamily==='relation-reference'||t.semanticFamily==='relation-reference')c.add('C07');
  if(s.junction||t.junction)c.add('C08');
  if(s.systemId==='bpmn'||t.systemId==='bpmn')c.add('C09');
  if(s.systemId==='planning'||t.systemId==='planning'||domain.some(id=>id.startsWith('planning:')))c.add('C10');
  if(s.systemId==='estimation'||t.systemId==='estimation')c.add('C11');
  if(s.systemId==='wbs'||t.systemId==='wbs')c.add('C12');
  if(s.systemId==='dfd'||t.systemId==='dfd')c.add('C13');
  if(s.groupingPolicy||t.groupingPolicy){c.add('C16');c.add('C22');}
  if(properties.length||backingProperties.length)c.add('C24');
  if(['connector','annotation','group','view-reference','relation-reference'].includes(s.semanticFamily)||['connector','annotation','group','view-reference','relation-reference'].includes(t.semanticFamily))c.add('C23');
  if(s.sourceKind==='dot-local')c.add('C21');
  for(const id of candidates)for(const check of ruleMap.get(id).instanceChecks)c.add(check);
  return [...c].sort(compare);
}
const headers=['source_type_id','target_type_id','source_qualified_type','target_qualified_type','source_family','target_family','source_owner','target_owner','existing_domain_relation_ids','existing_domain_property_reference_paths','existing_backing_relationship_reference_paths','existing_native_descriptor_relation_ids','existing_owner_reference_paths','contextual_generic_relation_ids','conditional_prerequisite_relation_ids','explicit_identity_relation_ids','annotation_relation_ids','authored_extension_carriers','proposed_rule_ids','semantic_recommendation','identity_policy','required_instance_check_ids'];
const csvCell=v=>{const s=Array.isArray(v)?v.join('|'):String(v);return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
const rows=[headers.join(',')];
const counts={types:nodes.length,orderedPairs:0,typeDiagonalPairs:0,pairsWithExistingDomainRelation:0,pairsWithExistingDomainPropertyReference:0,pairsWithBackingRelationshipReference:0,pairsWithNativeDescriptorRelation:0,pairsWithOwnerReferences:0,pairsWithProposedBridge:0,pairsWithNoCuratedBridge:0,domainRelationTriples:0,domainPropertyReferenceTriples:0,backingRelationshipReferenceTriples:0,nativeDescriptorTriples:0,ownerReferenceTriples:0,annotationAdmissiblePairs:0,ruleMatchCounts:Object.fromEntries(rules.map(r=>[r.id,0]))};
for(const s of nodes)for(const t of nodes){
  const domain=get(domainPairs,s,t),native=get(nativePairs,s,t),owner=get(ownerPairs,s,t),properties=get(propertyPairs,s,t),backingProperties=get(backingPropertyPairs,s,t);
  const candidates=rules.filter(r=>matchRule(s,t,r)).map(r=>r.id);
  for(const id of candidates)counts.ruleMatchCounts[id]++;
  const annotation=s.qualifiedType==='universal:annotation'?['universal:annotates']:[];
  const ext=s.sourceKind==='dot-local'?['native.knowledgeGraph.relations',...(s.sourceApiType==='memory'?['memory.assertions']:[])]:[];
  const identity=s.semanticFamily.endsWith('reference')||t.semanticFamily.endsWith('reference')?'exact-pointer-target;no-inferred-equivalence':s.inventoryId===t.inventoryId?'reuse-same-canonical-instance;distinct-instances-remain-distinct;no-inferred-equivalence':'preserve-cross-type-identities;correspondence-only-with-explicit-evidence;no-inferred-equivalence';
  const recommendation=candidates.length?'conditional-curated-candidate':domain.length||native.length||owner.length||properties.length||backingProperties.length?'existing-owner-or-domain-semantics-only':'explicit-context-only';
  rows.push([s.inventoryId,t.inventoryId,s.qualifiedType,t.qualifiedType,s.semanticFamily,t.semanticFamily,s.owner,t.owner,domain,properties,backingProperties,native,owner,['universal:relates','universal:custom'],['universal:depends-on'],['universal:is-the-same'],annotation,ext,candidates,recommendation,identity,pairChecks(s,t,domain,native,owner,properties,backingProperties,candidates)].map(csvCell).join(','));
  counts.orderedPairs++;if(s.inventoryId===t.inventoryId)counts.typeDiagonalPairs++;
  if(domain.length)counts.pairsWithExistingDomainRelation++;if(native.length)counts.pairsWithNativeDescriptorRelation++;if(owner.length)counts.pairsWithOwnerReferences++;
  if(properties.length)counts.pairsWithExistingDomainPropertyReference++;if(backingProperties.length)counts.pairsWithBackingRelationshipReference++;
  if(candidates.length)counts.pairsWithProposedBridge++;else counts.pairsWithNoCuratedBridge++;
  counts.domainRelationTriples+=domain.length;counts.nativeDescriptorTriples+=native.length;counts.ownerReferenceTriples+=owner.length;counts.annotationAdmissiblePairs+=annotation.length?1:0;
  counts.domainPropertyReferenceTriples+=properties.length;counts.backingRelationshipReferenceTriples+=backingProperties.length;
}
assert(counts.orderedPairs===nodes.length**2,'Cartesian pair count mismatch');
assert(counts.typeDiagonalPairs===nodes.length,'Type diagonal mismatch');
assert(counts.annotationAdmissiblePairs===nodes.length,'Annotates source rule mismatch');
for(const [id,count] of Object.entries(counts.ruleMatchCounts))assert(count>0,'Dead proposed rule '+id);
const hasDomain=(s,t,id)=>domainPairs.get(pairKey('node:'+s,'node:'+t))?.has(id)??false;
// Representative negatives detect the dangerous sources×targets shortcut.
assert(hasDomain('dfd:external-entity','dfd:process','dfd:data-flow'),'Missing valid DFD endpoint pair');
assert(!hasDomain('dfd:external-entity','dfd:data-store','dfd:data-flow'),'Invalid DFD domain/range product admitted');
assert(!hasDomain('wbs:work-package','wbs:work-package','wbs:decomposes'),'WBS leaf incorrectly decomposes');
assert(!hasDomain('bpmn:event-based-gateway','bpmn:end-event','bpmn:sequence-flow'),'BPMN explicit gateway pairs ignored');
assert(hasDomain('archimate4:applicationComponent','archimate4:path','archimate4:realization'),'ArchiMate directed realization missing');
assert(!hasDomain('archimate4:path','archimate4:applicationComponent','archimate4:aggregation'),'ArchiMate matrix direction lost');
assert(get(domainPairs,nodeById.get('node:planning:scope'),nodeById.get('native:work_item')).includes('planning:schedules'),'Cross-pack native Planning endpoint unresolved');
assert(get(ownerPairs,nodeById.get('native:work_item'),nodeById.get('native:feature')).includes('work_item.intentRefs[role=implements]'),'Existing work intent missing');
assert(!get(ownerPairs,nodeById.get('native:work_item'),nodeById.get('node:archimate4:applicationComponent')).length,'Proposed domain intent mislabeled existing');
assert(!matchRule(nodeById.get('native:safe_team'),nodeById.get('node:safe:portfolio'),ruleMap.get('BR30')),'Explicit correspondence pairs expanded into Cartesian product');
assert(counts.domainPropertyReferenceTriples===bpmnReferencePolicy.counts.nodeReferenceTriples,'BPMN property triple count mismatch');
assert(counts.pairsWithExistingDomainPropertyReference===bpmnReferencePolicy.counts.nodeEndpointPairs,'BPMN property pair count mismatch');
const hasProperty=(s,t,field)=>get(propertyPairs,nodeById.get('node:bpmn:'+s),nodeById.get('node:bpmn:'+t)).includes('bpmn:'+s+'.properties.'+field);
assert(hasProperty('task','participant','participantId'),'Missing child-to-pool property reference');
assert(hasProperty('participant','process','processId')&&!hasProperty('participant','sub-process','processId'),'Pool representation target restriction lost');
assert(hasProperty('call-activity','process','calledProcessId')&&!hasProperty('call-activity','sub-process','calledProcessId'),'Invoked process incorrectly treated as arbitrary containment');
assert(hasProperty('boundary-event','task','activityId')&&!hasProperty('boundary-event','lane','activityId'),'Boundary attachment target restriction lost');
assert(!hasProperty('group','participant','participantId')&&!hasProperty('message','participant','participantId'),'Undeclared BPMN scope field admitted');
assert(!get(propertyPairs,nodeById.get('native:work_item'),nodeById.get('node:bpmn:participant')).length,'Foreign task incorrectly acquired BPMN membership');
assert(get(backingPropertyPairs,nodeById.get('derived:universal:relation'),nodeById.get('node:bpmn:message')).includes('backing[edge:bpmn:message-flow].properties.messageId'),'Message-flow payload reference omitted');
assert(!matchRule(nodeById.get('node:bpmn:call-activity'),nodeById.get('node:bpmn:participant'),ruleMap.get('BR41')),'Context membership wrongly broadened BPMN field semantics');
assert(matchRule(nodeById.get('native:work_item'),nodeById.get('node:bpmn:participant'),ruleMap.get('BR41'))&&!matchRule(nodeById.get('native:work_item'),nodeById.get('node:bpmn:participant'),ruleMap.get('BR39')),'Foreign pool context conflated with BPMN scope');
assert(!matchRule(nodeById.get('node:bpmn:participant'),nodeById.get('node:bpmn:process'),ruleMap.get('BR39')),'Pool representation incorrectly projected as member-of');
// Small source-resolution fixtures verify the precise inherited-scope boundary
// documented by this analysis; they do not exercise an application mutation.
const entity=(id,type,properties={})=>({id,type,properties});
const contextDocument={entities:Object.fromEntries([
  entity('process','process'),entity('pool','participant',{processId:'process'}),
  entity('sub','sub-process',{processId:'process'}),entity('lane','lane',{processId:'sub'}),
  entity('task','task',{laneId:'lane'}),entity('boundary','boundary-event',{activityId:'task'}),
  entity('group','group',{participantId:'pool'}),entity('foreign','progress:work_item',{participantId:'pool'}),
].map(e=>[e.id,e])),relationships:{}};
const context=createBpmnContext(contextDocument,bpmnModule.bpmnVocabulary);
assert(context.scopes.get('task')?.processId==='sub'&&context.scopes.get('task')?.participantId==='pool','Lane/process/unique-pool resolution changed');
assert(context.scopes.get('boundary')?.processId==='sub'&&context.scopes.get('boundary')?.participantId==='pool','Attached boundary-event scope resolution changed');
assert(!context.references.get('boundary')?.laneId&&!Object.hasOwn(context.scopes.get('boundary')??{},'laneId'),'Unsupported inherited boundary-event lane membership');
assert(!context.scopes.get('process')?.participantId,'Bare process incorrectly assigned to a pool');
assert(!context.references.get('group')?.participantId&&!context.entities.has('foreign'),'Undeclared or foreign reference owner admitted');
const ambiguous=createBpmnContext({...contextDocument,entities:{...contextDocument.entities,pool2:entity('pool2','participant',{processId:'process'})}},bpmnModule.bpmnVocabulary);
assert(ambiguous.ambiguousParticipants.has('task')&&!ambiguous.scopes.get('task')?.participantId,'Ambiguous pools incorrectly disambiguated');
const invalidMessage={entities:{event:entity('event','start-event',{eventKind:'timer',messageId:'payload'}),payload:entity('payload','message')},relationships:{}};
assert(validateBpmn(invalidMessage,bpmnModule.bpmnVocabulary).some(d=>d.code==='bpmn_event_message'),'Event payload-kind guard omitted');
const csv=Buffer.from(rows.join('\n')+'\n','utf8');
const gzip=gzipSync(csv,{level:9,mtime:0});
// RFC 1952 mtime bytes are explicitly fixed even on runtimes that ignore the option.
gzip.writeUInt32LE(0,4);
assert(gunzipSync(gzip).equals(csv),'gzip round-trip mismatch');
assert(gzip.readUInt32LE(4)===0,'Non-deterministic gzip timestamp');
counts.csvBytes=csv.length;counts.gzipBytes=gzip.length;counts.csvSha256=createHash('sha256').update(csv).digest('hex');counts.gzipSha256=createHash('sha256').update(gzip).digest('hex');
manifest.analysisTooling={kind:'static-descriptor-and-bounded-reference-resolution-analysis',runtimeFeaturesChanged:false,conformanceClaim:false,nativeDescriptorCount:98,ownerIntentPairs:35,bpmnPropertyReferenceCounts:bpmnReferencePolicy.counts,checks:'Current native descriptors compared; all referenced types/rules/checks resolve; all type pairs emitted; selected positive/negative endpoint fixtures; exact declared BPMN property targets and bounded scope-resolution fixtures; foreign context separated from BPMN membership; gzip round-trip and fixed mtime.'};
inventory.pairAnalysis=counts;
pairRules.analysisCounts=counts;
const writeJson=(name,value)=>fs.writeFileSync(path.join(out,name),JSON.stringify(value,null,2)+'\n');
writeJson('node-types.json',inventory);writeJson('vocabulary-inventory.json',manifest);writeJson('pair-rules.json',pairRules);fs.writeFileSync(path.join(out,'node-pairs.csv.gz'),gzip);
console.log(JSON.stringify({counts,files:['node-types.json','vocabulary-inventory.json','pair-rules.json','node-pairs.csv.gz']},null,2));
