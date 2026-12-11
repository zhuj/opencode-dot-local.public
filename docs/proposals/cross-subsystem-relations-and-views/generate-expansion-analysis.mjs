import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';

// Design-analysis tooling only. No imports of application writers and no changes
// to the observed 250-type inventory or runtime registration.
const out=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(out,'../../..');
const read=p=>fs.readFileSync(path.join(out,p),'utf8');
const compare=(a,b)=>a<b?-1:a>b?1:0;
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const baseline=JSON.parse(read('node-types.json'));
const currentNodes=baseline.nodes;
const currentById=new Map(currentNodes.map(n=>[n.inventoryId,n]));
const currentType=id=>{assert(currentById.has(id),'Unknown current type '+id);return currentById.get(id).qualifiedType;};
const proposalVersion='0.1.0';
const txt=(label,extra={})=>({type:'string',label,...extra});
const num=(label,extra={})=>({type:'number',label,...extra});
const bool=(label,defaultValue=false)=>({type:'boolean',label,default:defaultValue});
const choices=(label,options,defaultValue=options[0])=>({type:'enum',label,options,default:defaultValue});
const ref=(label,required=false)=>txt(label,{format:'object-reference',required});
const ordinal=()=>num('Authored member order',{integer:true,minimum:0,required:true});
const displayOrder=()=>num('Preferred display order only',{integer:true,minimum:0});
const common={description:txt('Description')};
const multiplicity={lower:num('Lower multiplicity',{integer:true,minimum:0,default:1}),upper:txt('Upper multiplicity: nonnegative integer or *',{default:'1'})};
const memberProps={...common,ordinal:ordinal()};
const node=(id,label,semanticFamily,properties={},extra={})=>({id,label,semanticFamily,properties:{...common,...properties},...extra});
const edge=(id,label,sources,targets,extra={})=>({id,label,sources,targets,connections:sources.flatMap(source=>targets.map(target=>({source,target}))),allowSelf:false,allowParallel:false,...extra});
const vocab=(id,label,nodeTypes,edgeTypes,validationRules,extra={})=>({id,proposedVersion:proposalVersion,installed:false,status:'proposed-finite-subset',label,proposedOwner:id,proposedSourceFiles:{vocabulary:`src/subsystems/${id}/vocabulary.ts`,validation:`src/subsystems/${id}/validation.ts`},proposedSourceDirectories:[`.${id}/nodes`,`.${id}/edges`],nodeTypes,edgeTypes,validationRules,...extra});
const dt=['scalar','record','enum','alias','collection','union'].map(id=>'data-type:'+id);
const nativeActorRefs=['native:safe_team'].map(currentType);
const architectureActorRefs=['node:archimate4:businessActor','node:archimate4:role'].map(currentType);
const roleSubjects=['node:archimate4:businessActor','node:archimate4:role','node:archimate4:applicationComponent','node:archimate4:node','node:archimate4:device','node:archimate4:systemSoftware','native:safe_team'].map(currentType);

const vocabularies=[
  vocab('use-case','Use case',[
    node('actor','Actor role','organization',{roleKind:choices('Role kind',['person','organization','system','other'])},{identityNote:'Create only when a distinct subject-relative role is useful. Existing compatible actors can participate directly without a duplicate actor record.'}),
    node('use-case','Use case','behavior',{goal:txt('User-visible goal'),level:choices('Scope level',['user-goal','summary','subfunction']),precondition:txt('Precondition narrative'),successCondition:txt('Success condition narrative')},{identityNote:'A native scenario is a retained path or variant, not automatically a duplicate of this goal-oriented use case.'}),
    node('system-boundary','System boundary','group',{subjectRef:ref('Optional represented subject'),scopeStatement:txt('Declared system scope')},{presentationRole:'background-container',defaultImplementationGapScope:false}),
  ],[
    edge('participates-in','Participates in',['use-case:actor',...architectureActorRefs,...nativeActorRefs],['use-case:use-case'],{properties:{role:choices('Participation',['primary','supporting','other'])},checks:['X04'],meaning:'Actor-role participation; no call order or work assignment. Native/architecture reuse retains source identity.'}),
    edge('in-scope','In system scope',['use-case:use-case'],['use-case:system-boundary'],{checks:['X04'],meaning:'Explicit non-owning subject scope; the same reusable use case may have several explicitly declared subjects. Geometry is not the source.'}),
    edge('includes','Includes behavior',['use-case:use-case'],['use-case:use-case'],{checks:['X04'],meaning:'Including use case points to included use case. Not a task prerequisite or hierarchy.'}),
    edge('extends','Extends behavior',['use-case:use-case'],['use-case:use-case'],{properties:{condition:txt('Extension condition',{required:true,minLength:1}),locationHint:txt('Narrative extension location')},checks:['X04'],meaning:'Extension points toward the extended use case. This finite subset uses a narrative location hint, not a full addressable UML ExtensionPoint metamodel.'}),
    edge('generalizes','Specializes',['use-case:actor','use-case:use-case'],['use-case:actor','use-case:use-case'],{connections:[{source:'use-case:actor',target:'use-case:actor'},{source:'use-case:use-case',target:'use-case:use-case'}],checks:['X04'],meaning:'Specific role/use case points to its general role/use case; cross-kind generalization is rejected.'}),
  ],['X01','X02','X03','X04','X13'],{deferred:['Formal ExtensionPoint objects','Executable use-case behavior','Automatic scenario/process generation']}),
  vocab('data-type','Shared data type',[
    node('scalar','Scalar type','type-definition',{scalarKind:choices('Scalar kind',['string','boolean','integer','number','bytes','date','date-time','uuid','null','unknown','custom']),minimum:num('Optional numeric minimum'),maximum:num('Optional numeric maximum'),minLength:num('Optional minimum length',{integer:true,minimum:0}),maxLength:num('Optional maximum length',{integer:true,minimum:0}),pattern:txt('Optional declared pattern'),formatHint:txt('Format hint'),unit:txt('Measurement unit')},{identityNote:'Primitive meaning, format and units require a declared consumer profile. Similar names do not prove assignment compatibility.'}),
    node('record','Record type','type-definition',{openness:choices('Additional fields',['closed','open']),namespace:txt('Namespace'),contractVersion:txt('Authored contract version')}),
    node('field','Record field','structural-member',{...memberProps,wireName:txt('Serialized field name'),required:bool('Required presence',true),nullable:bool('Allows null'),readOnly:bool('Read only')},{canonicalParent:'Exactly one data-type:record via has-field.'}),
    node('enum','Enumeration type','type-definition',{literalDomain:choices('Literal domain',['string','integer','number','boolean','mixed'])}),
    node('enum-value','Enumeration value','structural-member',{...memberProps,literalKind:choices('Literal kind',['string','integer','number','boolean','null']),literal:txt('Canonical literal text',{required:true})},{canonicalParent:'Exactly one data-type:enum via has-value; lexical text is a scalar literal, never a hidden JSON member array.'}),
    node('alias','Named type alias','type-definition',{opaque:bool('Distinct nominal type')},{identityNote:'An alias keeps its own name/identity. alias-of is not universal:is-the-same.'}),
    node('collection','Collection type','type-definition',{collectionKind:choices('Collection kind',['list','set','map']),minItems:num('Minimum size',{integer:true,minimum:0,default:0}),maxItems:txt('Maximum size: nonnegative integer or *',{default:'*'})}),
    node('union','Union type','type-definition',{unionKind:choices('Union kind',['any-of','one-of','tagged']),discriminator:txt('Discriminator field for tagged union')}),
    node('variant','Union variant','structural-member',{...memberProps,tagValue:txt('Discriminator value')},{canonicalParent:'Exactly one data-type:union via has-variant.'}),
  ],[
    edge('has-field','Owns field',['data-type:record'],['data-type:field'],{singleOwner:true,checks:['X05'],ownership:true}),
    edge('field-type','Field has type',['data-type:field'],dt,{maxOutgoing:1,checks:['X05'],requiredForCompleteSource:true}),
    edge('has-value','Owns enum value',['data-type:enum'],['data-type:enum-value'],{singleOwner:true,checks:['X05'],ownership:true}),
    edge('alias-of','Alias of',['data-type:alias'],dt,{maxOutgoing:1,checks:['X05'],requiredForCompleteSource:true}),
    edge('item-type','Collection item type',['data-type:collection'],dt,{maxOutgoing:1,checks:['X05'],condition:'collectionKind is list or set; exactly one item type then, no map key/value slots.'}),
    edge('key-type','Map key type',['data-type:collection'],['data-type:scalar','data-type:enum','data-type:alias'],{maxOutgoing:1,checks:['X05'],condition:'collectionKind is map; resolve aliases and apply the chosen consumer key-domain rules.'}),
    edge('value-type','Map value type',['data-type:collection'],dt,{maxOutgoing:1,checks:['X05'],condition:'collectionKind is map; exactly one key and one value type, no item-type slot.'}),
    edge('has-variant','Owns union variant',['data-type:union'],['data-type:variant'],{singleOwner:true,checks:['X05'],ownership:true}),
    edge('variant-type','Variant has type',['data-type:variant'],dt,{maxOutgoing:1,checks:['X05'],requiredForCompleteSource:true}),
  ],['X01','X02','X03','X05','X13'],{deferred:['Full JSON Schema keyword coverage','Generic type parameters and dependent types','Implicit unit conversion','Automatic assignment-compatibility proofs']}),
  vocab('class','Class and interface',[
    node('classifier','Classifier','classifier',{classifierKind:choices('Classifier kind',['class','interface']),abstract:bool('Abstract'),namespace:txt('Namespace')}),
    node('property','Property','structural-member',{...memberProps,...multiplicity,visibility:choices('Visibility',['public','protected','private','package']),static:bool('Static'),readOnly:bool('Read only'),nullable:bool('Allows null'),defaultExpression:txt('Opaque default expression')},{canonicalParent:'Exactly one class:classifier via owns-property.'}),
    node('operation','Operation','behavior-member',{...memberProps,visibility:choices('Visibility',['public','protected','private','package']),static:bool('Static'),abstract:bool('Abstract'),query:bool('Declared query operation')},{canonicalParent:'Exactly one class:classifier via owns-operation.'}),
    node('parameter','Parameter or return','structural-member',{...memberProps,...multiplicity,direction:choices('Direction',['in','out','inout','return']),nullable:bool('Allows null'),defaultExpression:txt('Opaque default expression')},{canonicalParent:'Exactly one class:operation via has-parameter. At most one return parameter in this finite subset.'}),
  ],[
    edge('owns-property','Owns property',['class:classifier'],['class:property'],{singleOwner:true,ownership:true,checks:['X06']}),
    edge('owns-operation','Owns operation',['class:classifier'],['class:operation'],{singleOwner:true,ownership:true,checks:['X06']}),
    edge('has-parameter','Owns parameter',['class:operation'],['class:parameter'],{singleOwner:true,ownership:true,checks:['X06']}),
    edge('property-type','Property has type',['class:property'],[...dt,'class:classifier'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X05','X06']}),
    edge('parameter-type','Parameter has type',['class:parameter'],[...dt,'class:classifier'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X05','X06']}),
    edge('generalizes','Specializes classifier',['class:classifier'],['class:classifier'],{checks:['X06'],condition:'Specific classifier points to general classifier; reject cycles. Language-specific multiple-inheritance rules are a separate declared profile.'}),
    edge('realizes','Realizes interface',['class:classifier'],['class:classifier'],{checks:['X06'],condition:'Source is class and target is interface; a diagram relation alone does not prove implementation conformity.'}),
    edge('association','Binary association',['class:classifier'],['class:classifier'],{allowSelf:true,allowParallel:true,properties:{sourceRole:txt('Source-end role'),targetRole:txt('Target-end role'),sourceLower:num('Source lower',{integer:true,minimum:0,default:0}),sourceUpper:txt('Source upper integer or *',{default:'*'}),targetLower:num('Target lower',{integer:true,minimum:0,default:0}),targetUpper:txt('Target upper integer or *',{default:'*'}),navigation:choices('Navigation',['none','source-to-target','target-to-source','both']),aggregation:choices('Aggregation',['none','shared','composite']),aggregateEnd:choices('Aggregate end',['source','target'])},checks:['X06'],meaning:'One canonical binary relationship with scalar end metadata. Recursive type associations are allowed; type-level self association is not a self-containing runtime instance.'}),
  ],['X01','X02','X03','X05','X06','X13'],{deferred:['Association classes and n-ary associations','Addressable association-end objects','Language-specific generics/overload resolution','Executable method bodies and full UML conformance']}),
  vocab('sequence','Ordered interaction',[
    node('interaction','Interaction','behavior',{scenarioScope:txt('Chosen scenario/variant scope'),completeness:choices('Specification state',['partial','complete'])}),
    node('lifeline','Lifeline role','interaction-role',{roleName:txt('Role or instance name',{required:true}),displayOrder:displayOrder()},{canonicalParent:'Exactly one sequence:interaction via has-lifeline.',identityNote:'Two roles can reference the same participant/classifier without becoming the same lifeline.'}),
    node('event','Occurrence event','interaction-event',{eventKind:choices('Occurrence kind',['send','receive','occurrence']),displayOrder:displayOrder()},{canonicalParent:'Exactly one interaction/operand via contains; exactly one on-lifeline. displayOrder never creates semantic precedence.',defaultImplementationGapScope:false}),
    node('execution','Execution span','interaction-structure',{displayOrder:displayOrder()},{canonicalParent:'Exactly one interaction/operand via contains; one execution-on, starts-at and finishes-at. Referenced events retain their own parent.',defaultImplementationGapScope:false}),
    node('fragment','Combined or referenced fragment','interaction-structure',{operator:choices('Operator',['alt','opt','loop','par','critical','ref']),displayOrder:displayOrder(),minIterations:num('Minimum loop iterations',{integer:true,minimum:0,default:0}),maxIterations:txt('Maximum loop iterations or *',{default:'*'}),referencedInteractionRef:ref('Referenced interaction for ref')},{canonicalParent:'Exactly one interaction/operand via contains.',defaultImplementationGapScope:false}),
    node('operand','Fragment operand','interaction-structure',{ordinal:ordinal(),guard:txt('Authored guard')},{canonicalParent:'Exactly one sequence:fragment via has-operand; ordinal orders branches for reading, not sequential execution.',defaultImplementationGapScope:false}),
  ],[
    edge('has-lifeline','Owns lifeline',['sequence:interaction'],['sequence:lifeline'],{singleOwner:true,ownership:true,checks:['X07']}),
    edge('contains','Owns interaction item',['sequence:interaction','sequence:operand'],['sequence:event','sequence:execution','sequence:fragment'],{singleOwner:true,ownership:true,checks:['X07','X08']}),
    edge('has-operand','Owns operand',['sequence:fragment'],['sequence:operand'],{singleOwner:true,ownership:true,checks:['X08']}),
    edge('on-lifeline','Event occurs on',['sequence:event'],['sequence:lifeline'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X07']}),
    edge('execution-on','Execution on',['sequence:execution'],['sequence:lifeline'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X07']}),
    edge('starts-at','Execution starts at',['sequence:execution'],['sequence:event'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X07']}),
    edge('finishes-at','Execution finishes at',['sequence:execution'],['sequence:event'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X07']}),
    edge('precedes','Occurrence precedes',['sequence:event'],['sequence:event'],{properties:{reason:txt('Reason for authored order')},checks:['X07','X08'],meaning:'Authored semantic partial order, independent of coordinates, source-file order and displayOrder.'}),
    edge('message','Message',['sequence:lifeline'],['sequence:lifeline'],{allowSelf:true,allowParallel:true,properties:{messageKind:choices('Message kind',['sync-call','async-call','async-signal','reply']),sendEventRef:ref('Send occurrence',true),receiveEventRef:ref('Receive occurrence',true),payloadTypeRef:ref('Optional shared payload type'),signatureRef:ref('Optional operation signature'),replyToMessageRef:ref('Optional canonical call message for reply')},checks:['X07','X08'],identityNote:'The edge is the only mutable message source. universal:relation points to this edge; no independent sequence:message node exists.'}),
    edge('typed-by','Lifeline role typed by',['sequence:lifeline'],['class:classifier'],{maxOutgoing:1,checks:['X06','X07'],meaning:'Classifier of the role, not identity of a runtime instance.'}),
    edge('represents','Role represents participant',['sequence:lifeline'],['use-case:actor',...roleSubjects],{maxOutgoing:1,checks:['X07','X11'],meaning:'A role references its retained canonical subject; multiple roles may intentionally reference the same subject.'}),
    edge('executes','Execution refers to operation',['sequence:execution'],['class:operation'],{maxOutgoing:1,checks:['X06','X07'],meaning:'Specification of executed behavior, not an observed successful run.'}),
  ],['X01','X02','X03','X07','X08','X12','X13'],{deferred:['Found/lost messages and gates','Create/destroy lifetimes','Timing/duration/state invariants','Full UML interaction trace semantics','Runtime trace ingestion and automatic BPMN conversion']}),
  vocab('er','Entity and relationship',[
    node('entity','ER entity','data-structure',{modelLevel:choices('Modeling level',['conceptual','logical','physical']),storageFamily:choices('Storage family',['unspecified','relational','document','other']),namespace:txt('Namespace')},{identityNote:'A structural model may refine a native entity record. Reuse that record as context first; do not copy it automatically.'}),
    node('attribute','ER attribute','structural-member',{...memberProps,nullable:bool('Allows null'),storageTypeHint:txt('Optional provider type hint'),defaultExpression:txt('Opaque default expression')},{canonicalParent:'Exactly one er:entity via owns-attribute.'}),
    node('key','Entity key','key-structure',{kind:choices('Key kind',['candidate','primary','unique'])},{canonicalParent:'Exactly one er:entity via owns-key; at most one declared primary key per entity in this subset.'}),
    node('key-member','Ordered key member','structural-member',{ordinal:ordinal()},{canonicalParent:'Exactly one er:key via has-key-member; points to one attribute of the same entity.'}),
    node('foreign-key','Foreign-key refinement','key-structure',{onDelete:choices('Optional physical delete action',['unspecified','no-action','restrict','cascade','set-null']),onUpdate:choices('Optional physical update action',['unspecified','no-action','restrict','cascade','set-null'])},{canonicalParent:'Exactly one source er:entity via owns-foreign-key; one referenced key. Optional relational refinement, not required by every ER/storage model.'}),
    node('foreign-key-member','Foreign-key member mapping','structural-member',{ordinal:ordinal()},{canonicalParent:'Exactly one er:foreign-key via has-foreign-key-member; one source attribute and one target key-member. Ordinal preserves the declared composite mapping.'}),
  ],[
    edge('owns-attribute','Owns attribute',['er:entity'],['er:attribute'],{singleOwner:true,ownership:true,checks:['X09']}),
    edge('attribute-type','Attribute has type',['er:attribute'],dt,{maxOutgoing:1,requiredForCompleteSource:true,checks:['X05','X09']}),
    edge('owns-key','Owns key',['er:entity'],['er:key'],{singleOwner:true,ownership:true,checks:['X09']}),
    edge('has-key-member','Owns key member',['er:key'],['er:key-member'],{singleOwner:true,ownership:true,checks:['X09']}),
    edge('key-member-attribute','Key member selects attribute',['er:key-member'],['er:attribute'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X09']}),
    edge('owns-foreign-key','Owns foreign-key refinement',['er:entity'],['er:foreign-key'],{singleOwner:true,ownership:true,checks:['X09']}),
    edge('references-key','References candidate key',['er:foreign-key'],['er:key'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X09']}),
    edge('has-foreign-key-member','Owns foreign-key mapping',['er:foreign-key'],['er:foreign-key-member'],{singleOwner:true,ownership:true,checks:['X09']}),
    edge('source-attribute','Selects source attribute',['er:foreign-key-member'],['er:attribute'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X09']}),
    edge('target-key-member','Maps to target key member',['er:foreign-key-member'],['er:key-member'],{maxOutgoing:1,requiredForCompleteSource:true,checks:['X09']}),
    edge('relationship','Binary entity relationship',['er:entity'],['er:entity'],{allowSelf:true,allowParallel:true,properties:{sourceRole:txt('Source-end role'),targetRole:txt('Target-end role'),sourceLower:num('Source lower',{integer:true,minimum:0,default:0}),sourceUpper:txt('Source upper integer or *',{default:'*'}),targetLower:num('Target lower',{integer:true,minimum:0,default:0}),targetUpper:txt('Target upper integer or *',{default:'*'}),identifying:bool('Declared identifying relationship')},checks:['X09'],meaning:'Logical association with explicit cardinalities. It need not be a foreign key or a SQL table relationship.'}),
    edge('implements-relationship','Foreign key refines logical relation',['er:foreign-key'],['universal:relation'],{checks:['X09','X12'],condition:'Target pointer backs er:relationship with the matching source/target entity orientation. This refinement does not duplicate that relation or derive a foreign key automatically.'}),
  ],['X01','X02','X03','X05','X09','X13'],{deferred:['N-ary relationship nodes','Indexes and database-specific check/exclusion constraints','DDL execution/migrations','Automatic physical schema synthesis','Treating all storage models as SQL']}),
];

const propertyReferences=[
  {ownerType:'use-case:system-boundary',ownerKind:'node',path:'properties.subjectRef',targets:['archimate4:applicationComponent','archimate4:node','archimate4:product',currentType('native:project')],checks:['X04','X11'],meaning:'Optional explicit system subject; neither model ownership nor equivalence.'},
  {ownerType:'sequence:fragment',ownerKind:'node',path:'properties.referencedInteractionRef',targets:['sequence:interaction'],checks:['X07','X08','X12'],condition:'Required only for operator=ref; other operators have no ref target.'},
  {ownerType:'sequence:message',ownerKind:'relationship',path:'properties.sendEventRef',targets:['sequence:event'],checks:['X07'],condition:'Exactly one send event on source lifeline in the same interaction; one message owns use of that send occurrence.'},
  {ownerType:'sequence:message',ownerKind:'relationship',path:'properties.receiveEventRef',targets:['sequence:event'],checks:['X07'],condition:'Exactly one receive event on target lifeline in the same interaction; distinct from send occurrence.'},
  {ownerType:'sequence:message',ownerKind:'relationship',path:'properties.payloadTypeRef',targets:dt,checks:['X05','X07'],meaning:'One shared payload definition; no independent payload type copy or automatically editable projected type edge.'},
  {ownerType:'sequence:message',ownerKind:'relationship',path:'properties.signatureRef',targets:['class:operation'],checks:['X06','X07'],condition:'Call/reply signature when selected; parameter direction/type compatibility is profile-checked. Async-signal is not falsely typed as an operation call.'},
  {ownerType:'sequence:message',ownerKind:'relationship',path:'properties.replyToMessageRef',targets:['edge:sequence:message'],checks:['X07','X12'],condition:'Source messageKind=reply; target is an earlier sync-call in the same interaction with reversed roles. Pointer projection preserves both backing edge identities.'},
];

const checks={
  X01:'Future capability gate: register the vocabulary and exact version, canonical source/schema, nodeReferences and dependencies before creating or reading proposed types. No proposed endpoint or generic link is claimed implemented today.',
  X02:'Resolve canonical identity, actual source writer and revisions. Use guarded source mutation plans/receipts; owner labels are logical classifications, not arbitrary writable paths. No duplicate facts, copies, inferred equality or implicit lifecycle effects.',
  X03:'Validate the exact ordered endpoint pair, required scalar properties, self/parallel/cardinality rules and declared structural ownership. Type-diagonal rows allow distinct instances and do not override instance self-link checks.',
  X04:'Use-case participation is a role, in-scope is explicit subject membership, includes/extends preserve their distinct authored direction, and generalization is same-kind/acyclic. This subset rejects include cycles; narrative extension locations are not full UML ExtensionPoints. Actor reuse retains its original source type.',
  X05:'Shared types: every member has one declared parent and unique ordinal/name in its owner scope; required type slots resolve. Reject pure alias cycles but permit explicitly guarded recursive record/collection references with bounded reads. Check scalar-bound applicability/consistency, at least one enum literal/union variant, literal lexical domains/uniqueness, map-vs-item slots, union kind/tags and declared nullability. Assignment compatibility, units and wire/database profiles require their own policy; no name-based compatibility inference.',
  X06:'Class members remain stable canonical sources shown in compartments. Validate one owner, unique ordinals/signatures per declared language profile, at most one return parameter in this subset, valid multiplicities, acyclic generalization and class-to-interface realization. Association metadata describes type-level structure; implementation conformity is separate evidence.',
  X07:'Sequence: one root interaction per role/item via an acyclic ownership forest; event/execution lifelines share that root. One canonical message edge has distinct send/receive occurrences on its source/target roles; an occurrence is not reused by two messages. Execution start/finish are distinct and on its own lifeline. Semantic order is the acyclic union of authored precedes, send-before-receive and execution-start-before-finish constraints, with fragment scope checks. Layout/displayOrder never authors order. Source changes to message order update that one authority, not a duplicate message node.',
  X08:'Sequence fragments: alt/par have at least two operands; opt/loop/critical one; ref zero operands and one interaction reference in this finite subset. Operand ordinals organize branches, not sequential execution. Keep guards, loop bounds and concurrency explicit; reject order between mutually exclusive alternatives. Complete message ends and execution bounds must share compatible conditional/iteration scope; the initial subset rejects endpoints in different alt/opt/loop contexts. Explicit cross-par order is allowed if acyclic. This is a declared application subset, not a full UML trace-semantics verifier.',
  X09:'ER: modeling level/storage family belongs to the source contract, never a view toggle. Validate one owner for each attribute/key/member/refinement, valid multiplicities and unique nonnegative member ordinals. Key members select attributes of the owning entity. Foreign-key members form a complete ordered one-to-one mapping to the referenced key members, with source attributes of the owning source entity and compatible declared types; relative sorted order matters, not equal numeric ordinal values. Physical actions require a physical relational source and an explicit provider profile; no DDL execution or SQL assumption for general ER entities.',
  X10:'Curated bridge requires explicit purpose, abstraction level, direction, baseline and evidence. A native scenario/entity/interface is reused as context first; a retained structural model is created only for distinct meaning. Correspondence never proves identity, equivalence, completion or a passing observation.',
  X11:'Existing domain/native owners retain their rules: proposed work-intent target extensions, BPMN scope, architecture matrices, native SAFe, task queues, WBS decomposition, Planning dates and Estimation contribution arithmetic are independent. Informational cross-links do not set these fields or effects.',
  X12:'Special references: resolve universal:view by modelId+viewId and actual view type; resolve universal:relation to its exact backing edge. Property projections remain reads of the backing owner. Bound nested interaction/view/group/type expansion, show missing sources and scope drift, and distinguish context-only membership from authoritative containment.',
  X13:'Renderer/export capability gate: register the specialized view/adapter and its schema, dispatch and mutation contract. Compartment rows select their canonical member; sequence/swimlane views preserve source order/membership. Export a bounded revisioned projection with fidelity diagnostics; Mermaid is not a canonical writer or full-conformance certificate.',
};

const proposedNodes=vocabularies.flatMap(v=>v.nodeTypes.map(n=>({
  ...n,inventoryId:'proposed:'+v.id+':'+n.id,qualifiedType:v.id+':'+n.id,sourceApiType:'node:'+v.id+':'+n.id,
  owner:v.id,systemId:v.id,sourceKind:'proposed-authored-domain',status:'proposed-not-installed',version:proposalVersion,
  sourceFile:v.proposedSourceFiles.vocabulary,defaultImplementationGapScope:n.defaultImplementationGapScope??!['interaction-structure','interaction-event','group'].includes(n.semanticFamily),
  instanceChecks:v.validationRules,
})));
const proposedIds=proposedNodes.map(n=>n.inventoryId);
const P=q=>'proposed:'+q;
const CP=q=>{const n=currentNodes.find(n=>n.qualifiedType===q);assert(n,'Unknown qualified current type '+q);return n.inventoryId;};
const roots=['use-case:use-case',...dt,'class:classifier','class:operation','sequence:interaction','er:entity'].map(P);
const dtIds=dt.map(P);
const bridge=(id,predicate,sources,targets,condition,extra={})=>({id,predicate,sourceTypes:sources,targetTypes:targets,condition,status:'proposed-conditional-candidate',checks:['X01','X02','X10','X11'],...extra});
const rules=[
  bridge('XR01','work-intent:implements',['native:work_item'],proposedIds,'Extend existing canonical work intent to the selected proposed source/revision. Member/event/group helpers require explicit scope selection; do not create a competing implements edge.'),
  bridge('XR02','work-intent:investigates',['native:work_item'],proposedIds,'The work resolves an explicit uncertainty about this exact source; investigation is not implementation or approval.'),
  bridge('XR03','work-intent:verifies',['native:work_item'],proposedIds,'Verification work names an observable criterion and exact source revision; completion is separate from passing evidence.'),
  bridge('XR04','bridge:specifies',['native:prr','native:scenario_acceptance_criteria'],proposedIds,'An explicit native requirement/criterion governs a selected proposed object or member. A family match alone never implies coverage.'),
  bridge('XR05','bridge:verifies-specification',['native:unit_test','native:scenario_test','native:acceptance_test'],proposedIds,'The specification covers the selected source/member at a declared revision; a test record is not an observed passing result.'),
  bridge('XR06','bridge:governed-by',proposedIds,['native:adr'],'The retained ADR status/rationale applies to this exact modeling choice; it does not automatically govern every neighboring member.'),
  bridge('XR07','bridge:specified-by',['native:entity','native:interface','native:contract'],dtIds,'The structural type intentionally formalizes this retained native entity/interface/contract payload. Reuse the native narrative source; do not automatically copy its content.'),
  bridge('XR08','bridge:elaborates',['native:scenario'],[P('use-case:use-case')],'This existing scenario is one chosen path/variant through the use case, not an equivalent copy of its goal.'),
  bridge('XR09','bridge:elaborates',[P('sequence:interaction')],['native:scenario',P('use-case:use-case')],'The interaction specifies a declared path/variant and baseline. It is not automatically generated from all possible use-case behavior.',{checks:['X01','X02','X07','X08','X10','X11']}),
  bridge('XR10','bridge:realizes-behavior',[P('class:classifier'),P('class:operation')],[P('use-case:use-case')],'The classifier or operation is a designed implementation of a stated part of the use case. Evidence of implementation/acceptance remains separate.'),
  bridge('XR11','bridge:consumes-type',[P('use-case:use-case')],dtIds,'The use case declares an input contract in this subject scope; this is not event order or a runtime payload observation.'),
  bridge('XR12','bridge:produces-type',[P('use-case:use-case')],dtIds,'The use case declares an output contract in this subject scope; no data is materialized by the relation.'),
  bridge('XR13','bridge:corresponds-to',[P('use-case:actor')],[CP('archimate4:businessActor'),CP('archimate4:role'),CP('bpmn:participant'),CP('dfd:external-entity'),'native:safe_team'],'A distinct subject-relative actor role intentionally corresponds to this retained source. Prefer direct canonical participation when a separate role is unnecessary.',{symmetricCandidate:true}),
  bridge('XR14','bridge:elaborates',[CP('bpmn:process'),CP('bpmn:sub-process')],[P('use-case:use-case')],'The BPMN behavior details the selected use-case goal at a declared subject and scope. No control-flow or participant membership is imported.'),
  bridge('XR15','bridge:expresses-behavior',[P('use-case:use-case')],[CP('archimate4:service'),CP('archimate4:process')],'The user-visible goal expresses a concern of this architecture behavior, with explicit abstraction level and state.'),
  bridge('XR16','bridge:illustrates-scenario-of',[P('sequence:interaction')],[CP('bpmn:process'),CP('bpmn:sub-process'),CP('bpmn:task'),CP('dfd:process'),CP('archimate4:process'),CP('archimate4:service')],'The interaction is one explicit finite scenario of this behavior. Branches, loops and concurrency require a chosen scenario; geometry/topological sort cannot invent it.',{checks:['X01','X02','X07','X08','X10','X11']}),
  bridge('XR17','bridge:corresponds-to',['record','enum','alias','collection','union'].map(id=>P('data-type:'+id)),[CP('archimate4:businessObject'),CP('archimate4:dataObject')],'Related information concerns at declared granularity/state; architecture concepts, runtime values and structural contracts remain distinct.',{symmetricCandidate:true}),
  bridge('XR18','bridge:payload-type',[CP('bpmn:message'),CP('bpmn:data-object')],dtIds,'The BPMN information object deliberately uses this payload structure. This is a proposed typed bridge; current BPMN messageId names a message, not a schema.'),
  bridge('XR19','bridge:payload-type',['derived:universal:relation'],dtIds,'Only when the pointer backs a BPMN message-flow or DFD data-flow and its payload contract is explicitly authored. For a future sequence:message use its canonical payloadTypeRef projection instead of another editable fact.',{sourceBackingTypes:['bpmn:message-flow','dfd:data-flow'],checks:['X01','X02','X05','X10','X11','X12']}),
  bridge('XR20','bridge:corresponds-to',[P('class:classifier')],[P('data-type:record')],'The classifier state and record contract represent related structures at an explicitly declared boundary; behavior, identity and wire optionality remain different.',{symmetricCandidate:true,checks:['X01','X02','X05','X06','X10']}),
  bridge('XR21','bridge:maps-field',[P('class:property')],[P('data-type:field')],'An explicit serialization/contract mapping declares names, transformation and absence/nullability policy. Shared type use alone does not establish this mapping.'),
  bridge('XR22','bridge:corresponds-to',[P('er:entity')],[P('data-type:record')],'The storage/logical structure and contract record are intentionally aligned; retain the modeling level, independent ownership and migration boundary.',{symmetricCandidate:true,checks:['X01','X02','X05','X09','X10']}),
  bridge('XR23','bridge:maps-field',[P('er:attribute')],[P('data-type:field')],'An authored boundary mapping handles storage/wire representation and nullability; this is not attribute identity.'),
  bridge('XR24','bridge:persists-as',[P('class:classifier')],[P('er:entity')],'The classifier state is deliberately persisted through this entity representation; the relation does not assume one table per class or execute a migration.'),
  bridge('XR25','bridge:maps-to',[P('class:property')],[P('er:attribute')],'A declared member mapping specifies transformation, ownership and missing/null policy. No name-based automatic pairing.'),
  bridge('XR26','bridge:refines',[P('class:classifier'),P('er:entity')],['native:entity'],'A separate structural model adds typed detail to the retained native entity. Render/reuse the native record first and create this model only for a distinct purpose.'),
  bridge('XR27','bridge:specifies',[P('class:classifier'),P('class:operation')],['native:interface'],'Classifier kind must be interface when the source is a classifier; operation scope must match the selected retained interface contract.'),
  bridge('XR28','bridge:implements-part-of',[P('class:classifier')],[CP('archimate4:applicationComponent'),CP('archimate4:artifact')],'The classifier is a design/implementation part of the selected component or artifact at a declared revision; it does not prove deployment.'),
  bridge('XR29','bridge:specifies-behavior',[P('class:operation')],[CP('archimate4:service'),CP('archimate4:applicationInterface'),CP('archimate4:businessInterface')],'The operation signature defines a selected operation of this service/interface concern; owners and abstraction levels remain separate.'),
  bridge('XR30','bridge:implements-behavior',[P('class:operation')],[CP('bpmn:task'),CP('dfd:process')],'The operation implements the selected transformation/automated step; inspect BPMN taskKind and do not silently turn a manual activity into software.'),
  bridge('XR31','bridge:refines',[P('er:entity')],[CP('archimate4:businessObject'),CP('archimate4:dataObject')],'The entity gives an explicit logical/physical representation of the architecture information concern without claiming equivalence.'),
  bridge('XR32','bridge:stores-records-of',[CP('bpmn:data-store'),CP('dfd:data-store')],[P('er:entity')],'The store scope includes values described by this entity; storage location and entity definition are different objects.'),
  bridge('XR33','bridge:accesses-data',['derived:universal:relation'],[P('er:entity')],'Only a pointer backing a sequence:message may nominate this rule; an explicit read/write/change purpose describes the message data effect. The link does not observe or execute the operation.',{sourceBackingTypes:['sequence:message'],checks:['X01','X02','X07','X09','X10','X12']}),
  bridge('XR34','bridge:plans-delivery-of',[CP('planning:scope'),CP('planning:phase')],roots,'Plan a bounded change to this design scope. Only linked canonical queued work receives schedules; whole-scope membership needs a snapshot or reviewed drift policy.'),
  bridge('XR35','bridge:defines-delivery-of',[CP('wbs:work-package'),CP('wbs:deliverable')],roots,'The WBS package/deliverable explicitly names a change/result in this design scope. Decomposition does not assign tasks, dates or source ownership.'),
  bridge('XR36','bridge:estimates',[CP('estimation:task'),CP('estimation:estimate')],proposedIds,'The item/contribution estimates a scoped change to the selected design/member, not the intrinsic size of an existing object. Deduplicate contributions and preserve units.'),
  bridge('XR37','bridge:estimates',[CP('estimation:root'),CP('estimation:section')],roots,'This defines a bounded estimate scope; the relation itself contributes no points and only existing canonical estimate nodes roll up.'),
  bridge('XR38','bridge:delivers',['native:feature','native:safe_capability',CP('safe:feature'),CP('safe:capability'),CP('safe:enabler')],roots,'Delivery intent names a defined design result/change. Reuse native feature/capability/work sources and do not create modeled twins or declare outcomes achieved.'),
  bridge('XR39','bridge:refines',roots,[CP('mindmap:topic'),CP('universal:concept')],'The retained typed concept is an explicitly reviewed refinement of a discovery topic; keep both identities and their provenance.'),
  bridge('XR40','memory-assertion:about',['native:memory'],proposedIds,'A structured memory assertion deliberately references the proposed source with evidence/status; extend resolution after registration and retain the existing memory authority.'),
  bridge('XR41','bridge:uses-view',proposedIds,[CP('universal:view')],'The view reference is navigation or read-only embedded context of a declared compatible view type; it does not commit work to all members.',{checks:['X01','X02','X10','X12','X13']}),
  bridge('XR42','member-of',proposedIds,[CP('archimate4:grouping'),CP('bpmn:group')],'Explicit non-owning collection membership only; project an existing owner fact when it owns this meaning, otherwise use one canonical collection relation. Geometry and arbitrary links do not author it.',{checks:['X01','X02','X10','X11','X12']}),
  bridge('XR43','context-member-of',proposedIds,[CP('bpmn:participant')],'Proposed objects are foreign context deliberately grouped with a pool; they never acquire participantId or BPMN process membership.',{checks:['X01','X02','X10','X11','X12']}),
  bridge('XR44','context-member-of',[...currentNodes.map(n=>n.inventoryId),...proposedIds.filter(id=>!id.startsWith('proposed:use-case:'))],[P('use-case:system-boundary')],'Explicit context grouped with the boundary. It is distinct from use-case:in-scope and from system ownership; actor/use-case subject semantics are not inferred from containment.',{checks:['X01','X02','X04','X10','X12']}),
];

const specializedViews=[
  {id:'use-case:actor-map',owner:'use-case',inputTypes:['use-case:actor','use-case:use-case','use-case:system-boundary',...architectureActorRefs,...nativeActorRefs],capabilities:['role-specific-glyphs','source-backed-boundary-membership','shared-selection','canonical-reuse'],editRoute:'Owner participation/in-scope operations; foreign context uses a single context membership fact.',exportFamily:'use-case-or-labeled-graph',status:'proposed'},
  {id:'use-case:coverage-matrix',owner:'use-case',inputTypes:['use-case:use-case'],capabilities:['actor-by-use-case','scenario-and-criterion-coverage','unknown-versus-missing'],editRoute:'Explicit retained native scenario/criterion/work relation operation.',exportFamily:'table-or-labeled-graph',status:'proposed'},
  {id:'data-type:schema-tree',owner:'data-type',inputTypes:dt,capabilities:['canonical-member-rows','recursive-reference-expansion','type-usage','version-compare'],editRoute:'Guarded type/member/ordinal edits; recursion expands with limits.',exportFamily:'class-projection-or-labeled-graph',status:'proposed'},
  {id:'data-type:field-dictionary',owner:'data-type',inputTypes:['data-type:field','data-type:enum-value','data-type:variant'],capabilities:['member-table','canonical-identity','nullable-versus-required','consumer-profile-compatibility-report'],editRoute:'Patch the member source and its authoritative type/owner relations.',exportFamily:'table-or-labeled-graph',status:'proposed'},
  {id:'class:diagram',owner:'class',inputTypes:['class:classifier','class:property','class:operation','class:parameter'],capabilities:['classifier-compartments','member-row-selection','signature-editor','typed-association-ends'],editRoute:'Rows are the canonical member sources, not copied mutable card content.',exportFamily:'class',status:'proposed'},
  {id:'class:contract-table',owner:'class',inputTypes:['class:classifier','class:operation','class:parameter'],capabilities:['operation-table','shared-type-navigation','implementation-and-verification-coverage'],editRoute:'Guarded member operations plus explicit owner-backed bridge edits.',exportFamily:'table-or-class',status:'proposed'},
  {id:'sequence:canvas',owner:'sequence',inputTypes:['sequence:interaction'],capabilities:['partial-order','lifeline-roles','fragment-operands','canonical-message-edge','execution-spans','source-order-editor'],editRoute:'Move-message edits a validated semantic order plan; free arrangement edits only occurrence geometry/display preferences.',exportFamily:'sequence',status:'proposed'},
  {id:'sequence:message-ledger',owner:'sequence',inputTypes:['sequence:interaction'],capabilities:['canonical-edge-rows','send-receive-reference-columns','operation-payload-links','partial-order-diagnostics'],editRoute:'Message row selects the existing relationship; derived relation pointer is not a second source.',exportFamily:'table-or-sequence',status:'proposed'},
  {id:'er:diagram',owner:'er',inputTypes:['er:entity','er:attribute','er:key','er:key-member','er:foreign-key','er:foreign-key-member'],capabilities:['entity-compartments','cardinality-markers','ordered-composite-key-inspector','logical-physical-level-filter'],editRoute:'Guarded member/key/mapping operations; no automatic database migration.',exportFamily:'er',status:'proposed'},
  {id:'er:key-reference-inspector',owner:'er',inputTypes:['er:key','er:foreign-key'],capabilities:['ordered-member-table','source-target-mapping','type-and-arity-diagnostics'],editRoute:'One canonical mapping member per ordered source/target pair.',exportFamily:'table-or-er',status:'proposed'},
  {id:'shared:responsibility-swimlane',owner:'presentation',inputTypes:[],capabilities:['source-backed-lanes','explicit-context-membership','canonical-node-reuse','group-pool-foreground-rule'],editRoute:'Use the owning assignment/scope operation; a highlighted drop must explicitly choose a valid semantic change. Visual grouping alone remains presentation.',exportFamily:'swimlane-or-labeled-graph',status:'proposed',notANewSubsystem:true},
];

const integrationGates=[
  {id:'IG01',area:'Registration and compatibility',sources:['src/subsystems/index.ts','src/subsystems/types.ts','src/diagrams/profiles.ts','src/diagrams/composition.ts'],proposal:'Register exact proposed vocabulary/profile pins, dependency closure and explicit nodeReferences. Use modeled-source vocabulary registration; native subsystem entries are needed only for explicit tools/adapters, not new twins of native entity/interface/scenario. Preserve qualified identity, historical profiles and migration diagnostics. A proposed ID is not a runtime capability merely because this catalog contains it.'},
  {id:'IG02',area:'Canonical owner routing and enumeration',sources:['src/subsystems/domain-objects/storage.ts','src/app/diagram-source.ts','src/app/structree-object-service.ts'],proposal:'Add the five owner IDs to known routing/enumeration/schema/catalog paths as one reviewed change. Until then unknown custom vocabularies fall back to shared objects/relations; do not claim new dedicated source directories already work.'},
  {id:'IG03',area:'Scalar schemas and typed reference guards',sources:['src/subsystems/base/notation.ts','src/subsystems/base/property-schema.ts','src/subsystems/domain-objects/schema.ts','src/subsystems/object-reference-values.ts'],proposal:'Keep field/property/parameter/key-member sources normalized. PropertySpec remains scalar-compatible, including object-reference format. Register each reference target rule and owner-specific completeness/validation semantics; never hide member arrays or order in JSON strings.'},
  {id:'IG04',area:'Owner mutations and source authority',sources:['src/subsystems/domain-objects/patch.ts','src/subsystems/workflows/mutations.ts','src/subsystems/workflows/contracts.ts'],proposal:'Prepare complete multi-object ownership/order edits and review checksum/deletion/missing-target effects. Use source writers/receipts. Extend canonical work-intent target resolution once, rather than adding a second editable implements authority. Draft versus accepted-model completeness requires an explicit product decision.'},
  {id:'IG05',area:'Semantic projection and queries',sources:['src/diagrams/semantic-projection.ts','src/app/semantic-service.ts','src/subsystems/semantics/catalog.ts'],proposal:'Project exact typed properties, ownership and derived reference statements with path/revision provenance. Message edge properties and normalized membership are reads of one source; absence under incomplete bounded scope is unknown.'},
  {id:'IG06',area:'Specialized view adapters',sources:['src/diagrams/contracts.ts','src/diagrams/profiles.ts','src/diagrams/client/working-export.ts'],proposal:'Extend finite renderer/interaction schemas and all dispatch/validation paths together. Compartment, sequence and swimlane renderers retain canonical member/edge identity. A view switch never retypes an ER modeling level or changes class/data contracts.'},
  {id:'IG07',area:'Export capability and fidelity',sources:['src/subsystems/planning/export.ts','src/subsystems/estimation/export.ts','src/diagrams/client/working-export.ts'],proposal:'Export a bounded confirmed or explicitly working snapshot through a capability-pinned emitter. Keep source references, selected projection, omissions and any order linearization in a fidelity report. No Mermaid write-back or standard conformance claim follows from successful rendering.'},
];

const currentSubsystems=['archimate','base','bpmn','dependencies','dfd','domain-objects','estimation','knowledge-graph','memory','mindmap','planning','progress','safe','semantics','structree','tasks','wbs','workflows'];
const proposedSubsystems=vocabularies.map(v=>v.id).sort(compare);
const allSubsystems=[...currentSubsystems,...proposedSubsystems].sort(compare);
const familyCases={
  'use-case':{focus:'use-case goal, actor role or declared subject',archimate:'Use-case goals express architecture services/processes; actors reuse compatible canonical roles, and the subject boundary can reference a component.',bpmn:'A retained BPMN Process/Sub-Process elaborates a use-case goal at a declared subject scope.',dfd:'No default direct bridge: follow a scenario/process/input contract to data flow when that meaning is declared.',structree:'Retain native scenario paths and acceptance criteria; do not automatically replace them with use-case objects.',safe:'Feature/capability delivery scope names a selected user-visible use-case goal.',case:'Actor/use-case/scenario/acceptance coverage'},
  'data-type':{focus:'shared value/contract type or canonical field',archimate:'Record/enum/alias/collection/union contracts correspond to architecture information concerns at a declared level.',bpmn:'A BPMN Message/Data Object uses a declared shared payload type; messageId remains a message reference.',dfd:'A pointer to the actual DFD data-flow relation can carry a reviewed payload-type bridge; no new flow order is inferred.',structree:'A shared type specifies an existing native entity/interface/contract payload; native records remain authoritative context.',safe:'An enabler/feature/capability delivers a bounded contract-type change.',case:'Shared contract usage and field-change impact'},
  sequence:{focus:'interaction, role, canonical message or ordered occurrence',archimate:'Lifeline roles reference retained architecture participants; an interaction illustrates a chosen architecture behavior scenario.',bpmn:'One chosen finite process/task scenario may be illustrated by an interaction; do not derive it from BPMN geometry or arbitrary graph sorting.',dfd:'An explicitly selected transformation scenario can have an interaction illustration; payloads are referenced through the actual message/flow identity.',structree:'An interaction elaborates a retained native scenario; existing contracts/tests/work can target its canonical message through a relation pointer.',safe:'Delivery scope names a bounded integration interaction change without inventing task sequence order.',case:'Scenario-to-message-to-operation/payload/verification trace'},
  class:{focus:'classifier or canonical property/operation/parameter',archimate:'Classifier design implements part of a component/artifact; an operation specifies a selected service/interface concern.',bpmn:'An operation may implement an explicitly automated BPMN task; inspect taskKind and process scope.',dfd:'An operation may implement an explicitly selected DFD transformation, with its input/output contract retained.',structree:'Reuse native entity/interface first; retain a distinct typed classifier/member model only when it adds a different structural purpose.',safe:'Feature/enabler/capability scope delivers a reviewed classifier or operation change.',case:'Interface/member impact and implementation coverage'},
  er:{focus:'entity, attribute, logical relation or ordered key mapping',archimate:'An ER entity refines an architecture business/data object at an explicit conceptual/logical/physical level.',bpmn:'A BPMN Data Store stores records described by an ER entity; this does not change BPMN participant membership.',dfd:'A DFD Data Store stores records described by an ER entity; store location and entity definition remain distinct.',structree:'Reuse the native entity as context before creating a distinct logical/physical structural model; criteria/tests target exact attributes/keys.',safe:'A feature/enabler/capability delivers a bounded data-structure change; no automatic migration or operational success is inferred.',case:'Schema/key change impact and migration verification'},
};
const adapterResponsibilities={
  base:['infrastructure-contract','Reuse scalar notation, canonical source identity, universal base and pointer contracts; future generic links require registered endpoints.','IG01|IG03','New vocabulary mounted with exact dependency pins'],
  'domain-objects':['infrastructure-contract','Register dedicated source ownership, schema/export/enumeration and guarded patch routing for the new vocabulary.','IG02|IG03|IG04','Canonical source routing and compatibility diagnostics'],
  semantics:['infrastructure-contract','Project exact source statements and derived references with provenance; no second semantic writer or automatic truth inference.','IG05','Bounded typed queries, member usage and incomplete-scope diagnostics'],
  'knowledge-graph':['infrastructure-contract','The existing native knowledge adapter can reference registered qualified sources through its owner; it does not own copies of new domain nodes.','IG03|IG05','Native knowledge backlinks to modeled design detail'],
  workflows:['infrastructure-contract','Orchestrate reviewed multi-object creation, ownership/order edits, work-intent targeting and source checks through existing writers.','IG04','Prepared cross-owner edit plan and receipts'],
};
function existingIntegration(newId,oldId){
  const f=familyCases[newId];
  if(adapterResponsibilities[oldId]){const [role,proposal,gates,view]=adapterResponsibilities[oldId];return{role,proposal,gates,view,noSpecialBridge:'infrastructure responsibility; no business-node edge prescribed'};}
  if(['archimate','bpmn','dfd','structree','safe'].includes(oldId))return{role:oldId==='dfd'&&newId==='use-case'?'context-only-unless-explicit':'semantic-candidate',proposal:f[oldId],gates:'IG01|IG03|IG05',view:f.case,noSpecialBridge:oldId==='dfd'&&newId==='use-case'?'No default direct semantic bridge; traverse explicitly linked scenario/process/payload context.':'Only the catalog exact type/instance candidates apply; all other node pairs remain context-only.'};
  if(oldId==='tasks'||oldId==='progress')return{role:'shared-native-work-integration',proposal:`Extend existing work_item intent targeting to this ${f.focus}; Tasks and Progress reuse the same canonical work identity. Task queue/source/lifecycle remain owned by existing workflows.`,gates:'IG03|IG04|IG05',view:'Design/member -> canonical implementation/investigation/verification work',noSpecialBridge:'No duplicate task type or automatic queue/parent/blocker relationship; file PG references remain separate.'};
  if(oldId==='planning')return{role:'semantic-candidate',proposal:`Planning scope/phase can name a bounded change to this ${f.focus}; schedule only linked canonical queued work.`,gates:'IG03|IG04|IG05',view:'Design change roadmap through canonical work dates',noSpecialBridge:'No direct calendar assignment to arbitrary new design/member nodes.'};
  if(oldId==='estimation')return{role:'semantic-candidate',proposal:`A canonical sizing item/contribution estimates a scoped change to this ${f.focus}; root/section defines scope without adding points.`,gates:'IG03|IG05',view:'Design/member cost coverage and distinct-contribution pivot',noSpecialBridge:'Cross-links never roll up; preserve SP/effort/time distinctions and deduplicate contributions.'};
  if(oldId==='wbs')return{role:'semantic-candidate',proposal:`A work package/deliverable names a bounded design result involving this ${f.focus}.`,gates:'IG03|IG05',view:'WBS deliverable-to-design/member coverage',noSpecialBridge:'WBS decomposition does not establish source parentage, task queue membership or dates.'};
  if(oldId==='dependencies')return{role:'context-only-unless-explicit',proposal:`Reference this ${f.focus} as context for a dependency sketch; promote/relate sketch work through existing canonical-work correspondence before planning effects.`,gates:'IG03|IG05',view:'Dependency sketch with linked design context and canonical work',noSpecialBridge:'No new default direct semantic bridge. Includes, type references, class generalization, foreign keys and message order never become task blockers.'};
  if(oldId==='mindmap')return{role:'semantic-candidate',proposal:`A selected typed ${f.focus} can refine a retained discovery topic; keep both identities and provenance.`,gates:'IG03|IG05',view:'Discovery outline with typed design drill-down',noSpecialBridge:'Outline parentage is not domain containment or automatic promotion.'};
  if(oldId==='memory')return{role:'source-backed-evidence',proposal:`Structured memory assertions can reference this ${f.focus} after target registration, preserving evidence/status in the existing owner.`,gates:'IG03|IG05',view:'Rationale, disputed assumptions and source-revision evidence',noSpecialBridge:'PM files stay isolated; neither memory confidence nor accepted design proves observed execution or conformance.'};
  throw Error('Unclassified subsystem integration '+newId+' / '+oldId);
}
const newPairDefinitions={
  'class|data-type':['typed-reuse-and-correspondence','Properties/parameters point to shared type definitions; classifier-record and property-field mappings require explicit boundary meaning.','Class member -> shared type -> contract field usage','Shared type identity does not merge property and field identities.'],
  'class|er':['semantic-candidate','Classifier persists-as entity and property maps-to attribute with explicit transformation, modeling level and absence/nullability policy.','Class-to-ER persistence/member mapping','No automatic one-class/one-table mapping or database migration.'],
  'class|sequence':['typed-reuse-and-property-reference','Lifeline typed-by classifier; execution refers to operation; the canonical message signatureRef points to the operation.','Message -> operation -> parameter/type trace','Signature field is authoritative; no independent message node or competing editable signature edge.'],
  'class|use-case':['semantic-candidate','A classifier or operation realizes a selected part of a use-case behavior.','Use-case -> implementation-operation coverage','Design realization is not proof of completed implementation or acceptance.'],
  'data-type|er':['typed-reuse-and-correspondence','Attributes use shared types; entity-record correspondence and attribute-field mappings are explicit.','Attribute -> shared contract/type usage and compatibility','Logical/physical storage constraints remain with the ER owner; no SQL-only type assumption.'],
  'data-type|sequence':['backing-relationship-property-reference','The canonical message payloadTypeRef names one shared type. Read it through the backed relation with source-path provenance.','Message payload -> type/field impact','Lifelines/events are not themselves payload types. Message payload projection is not another editable fact.'],
  'data-type|use-case':['semantic-candidate','A use case may explicitly declare consumed/produced contract types in its subject scope.','Use-case input/output contract coverage','No payload observations, event order or data production are inferred.'],
  'er|sequence':['conditional-backing-relation-candidate','Only a pointer to a canonical sequence message may carry an authored accesses-data relation to an ER entity.','Message data effect -> entity/key change context','No default event/lifeline-to-entity bridge; a modeled data effect is not observed database execution.'],
  'er|use-case':['context-only-unless-explicit','No default direct bridge; use a declared scenario, interaction, contract or class mapping to explain data scope.','Use-case context -> scenario/message -> entity path','Keep an arbitrary context link contextual; no CRUD or persistence semantics from co-location.'],
  'sequence|use-case':['semantic-candidate','Interaction elaborates one use-case path/variant; lifeline roles can refer to retained use-case actor roles.','Use-case/scenario -> interaction -> message coverage','One role is not the participant object itself; two roles may reference one subject.'],
};

const nodeById=new Map([...currentNodes,...proposedNodes].map(n=>[n.inventoryId,n]));
const nodeByQualified=new Map([...currentNodes,...proposedNodes].map(n=>[n.qualifiedType,n]));
assert(currentNodes.length===250&&proposedNodes.length===28,'Review changed type universe before regeneration');
assert(nodeById.size===278&&nodeByQualified.size===278,'Duplicate current/proposed type identity');
assert(!proposedNodes.some(n=>n.qualifiedType==='sequence:message'),'Message duplicated as node');
const allNodes=[...currentNodes,...proposedNodes].sort((a,b)=>compare(a.inventoryId,b.inventoryId));
const proposedSet=new Set(proposedIds);
const edgeByQualified=new Map();
for(const v of vocabularies)for(const e of v.edgeTypes){
  const q=v.id+':'+e.id;assert(!edgeByQualified.has(q),'Duplicate proposed edge '+q);
  edgeByQualified.set(q,{...e,qualifiedType:q,owner:v.id});
}
const propertySpecKinds=new Set(['string','number','boolean','enum']);
const scalar=v=>v===null||['string','number','boolean'].includes(typeof v);
for(const v of vocabularies){
  const dependencyIds=new Set();
  const foreignNodes=new Set();
  for(const n of v.nodeTypes)for(const [key,p]of Object.entries(n.properties)){
    assert(propertySpecKinds.has(p.type),'Non-scalar property spec '+v.id+':'+n.id+'.'+key);
    if(Object.hasOwn(p,'default'))assert(scalar(p.default),'Non-scalar property default');
    if(p.type==='enum')assert(Array.isArray(p.options)&&p.options.every(x=>typeof x==='string'),'Invalid enum options');
  }
  for(const e of v.edgeTypes){
    const pairSet=new Set();
    for(const c of e.connections){
      assert(nodeByQualified.has(c.source)&&nodeByQualified.has(c.target),'Unknown edge endpoint '+v.id+':'+e.id);
      assert(e.sources.includes(c.source)&&e.targets.includes(c.target),'Connection outside declared sources/targets');
      const k=c.source+'\0'+c.target;assert(!pairSet.has(k),'Repeated edge endpoint pair');pairSet.add(k);
      for(const q of [c.source,c.target])if(!q.startsWith(v.id+':'))foreignNodes.add(q);
    }
    for(const [key,p]of Object.entries(e.properties??{}))assert(propertySpecKinds.has(p.type)&&(!Object.hasOwn(p,'default')||scalar(p.default)),'Non-scalar edge property '+key);
    for(const check of e.checks??[])assert(checks[check],'Unknown edge check '+check);
  }
  for(const r of propertyReferences.filter(r=>r.ownerType.startsWith(v.id+':'))){
    const owner=r.ownerKind==='node'?nodeByQualified.get(r.ownerType):edgeByQualified.get(r.ownerType);
    assert(owner?.properties[r.path.slice('properties.'.length)]?.format==='object-reference','Reference must be a declared scalar object-reference field: '+r.ownerType+'.'+r.path);
    for(const q of r.targets){
      assert(q.startsWith('edge:')?edgeByQualified.has(q.slice(5)):nodeByQualified.has(q),'Unknown property reference target '+q);
      if(!q.startsWith('edge:')&&!q.startsWith(v.id+':'))foreignNodes.add(q);
    }
  }
  for(const q of foreignNodes){const n=nodeByQualified.get(q);if(proposedSet.has(n.inventoryId))dependencyIds.add(n.systemId);else if(n.sourceKind!=='dot-local')dependencyIds.add(n.systemId);}
  v.nodeReferences=[...foreignNodes].sort(compare);
  v.dependencies=[...dependencyIds].sort(compare).map(id=>({id,version:proposedSubsystems.includes(id)?proposalVersion:id==='archimate4'?'4.0.0':'1.0.0',status:proposedSubsystems.includes(id)?'proposed-pin':'observed-pin-required-when-mounted'}));
  v.nativeSourceReferences=v.nodeReferences.filter(q=>nodeByQualified.get(q).sourceKind==='dot-local').map(q=>({qualifiedType:q,sourceApiType:nodeByQualified.get(q).sourceApiType,versionPolicy:'Resolve current registered native source schema; a graph namespace is not its writer version.'}));
  const owning=v.edgeTypes.filter(e=>e.ownership).map(e=>e.id);
  v.constraints=[...(owning.length?[{kind:'forest',edgeTypes:owning}]:[]),...(v.edgeTypes.some(e=>e.id==='generalizes')?[{kind:'acyclic',edgeTypes:['generalizes']}]:[]),...(v.id==='use-case'?[{kind:'acyclic',edgeTypes:['includes']}]:[]),...(v.id==='data-type'?[{kind:'acyclic',edgeTypes:['alias-of']}]:[]),...(v.id==='sequence'?[{kind:'acyclic',edgeTypes:['precedes']}]:[])];
  v.completenessPolicy='Reference/cardinality/ownership requirements are proposed complete-model checks. Decide draft diagnostics versus atomic complete-source creation before implementing UI commands; these are not accepted runtime APIs.';
}
for(const r of rules){
  for(const id of [...r.sourceTypes,...r.targetTypes])assert(nodeById.has(id),'Unknown bridge endpoint '+r.id+': '+id);
  for(const id of r.checks)assert(checks[id],'Unknown bridge check '+id);
}

const key=(a,b)=>a+'\0'+b;
const edgePairs=new Map(),propertyPairs=new Map(),backingPropertyPairs=new Map();
const add=(map,a,b,value)=>{const k=key(a,b);if(!map.has(k))map.set(k,new Set());map.get(k).add(value);};
for(const e of edgeByQualified.values())for(const c of e.connections)add(edgePairs,nodeByQualified.get(c.source).inventoryId,nodeByQualified.get(c.target).inventoryId,e.qualifiedType);
const referencesOutsideAdditionalPairs=[];
for(const r of propertyReferences)for(const target of r.targets){
  const sourceId=r.ownerKind==='node'?nodeByQualified.get(r.ownerType).inventoryId:'derived:universal:relation';
  const targetId=target.startsWith('edge:')?'derived:universal:relation':nodeByQualified.get(target).inventoryId;
  const referencePath=r.ownerKind==='node'?r.ownerType+'.'+r.path:'backing[edge:'+r.ownerType+'].'+r.path;
  if(!proposedSet.has(sourceId)&&!proposedSet.has(targetId))referencesOutsideAdditionalPairs.push({sourceTypeId:sourceId,targetTypeId:targetId,referencePath,targetBackingType:target,reason:'Both endpoints use already-counted reference-pointer types. The new conditional reference is retained in this catalog without re-emitting a baseline type-pair row.'});
  else add(r.ownerKind==='node'?propertyPairs:backingPropertyPairs,sourceId,targetId,referencePath);
}
const get=(map,a,b)=>[...(map.get(key(a,b))??[])].sort(compare);
const matchesForward=(a,b,r)=>r.sourceTypes.includes(a)&&r.targetTypes.includes(b);
const matchesRule=(a,b,r)=>matchesForward(a,b,r)||(r.symmetricCandidate===true&&matchesForward(b,a,r));
const csvCell=value=>{const s=Array.isArray(value)?value.join('|'):String(value??'');return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
const toCsv=(headers,rows)=>headers.join(',')+'\n'+rows.map(r=>headers.map(h=>csvCell(r[h])).join(',')).join('\n')+'\n';
const pairHeaders=['source_type_id','target_type_id','source_qualified_type','target_qualified_type','source_status','target_status','source_family','target_family','source_logical_owner','target_logical_owner','current_availability','proposed_domain_edge_ids','proposed_node_property_reference_paths','conditional_backing_relationship_reference_paths','proposed_bridge_rule_ids','future_generic_context_ids','future_conditional_prerequisite_ids','future_explicit_identity_ids','future_annotation_ids','semantic_disposition','identity_policy','required_instance_check_ids'];
const pairRows=[];
const counts={observedTypes:currentNodes.length,proposedTypes:proposedNodes.length,proposedVocabularies:vocabularies.length,proposedEdgeTypes:edgeByQualified.size,additionalOrderedNodePairs:0,currentToProposedPairs:0,proposedToCurrentPairs:0,proposedToProposedPairs:0,proposedTypeDiagonalPairs:0,pairsWithProposedDomainEdges:0,proposedDomainEdgeTriples:0,pairsWithProposedNodePropertyReferences:0,proposedNodePropertyReferenceTriples:0,pairsWithConditionalBackingPropertyReferences:0,conditionalBackingPropertyReferenceTriples:0,propertyReferencesOutsideAdditionalPairs:referencesOutsideAdditionalPairs.length,pairsWithCuratedBridge:0,pairsWithNoCuratedBridge:0,pairsWithNoSpecificSemantics:0,futureAnnotationPairs:0,bridgeRuleCount:rules.length,ruleMatchCounts:Object.fromEntries(rules.map(r=>[r.id,0]))};
for(const source of allNodes)for(const target of allNodes){
  const s=source.inventoryId,t=target.inventoryId;
  const sourceProposed=proposedSet.has(s),targetProposed=proposedSet.has(t);
  if(!sourceProposed&&!targetProposed)continue;
  const domain=get(edgePairs,s,t),properties=get(propertyPairs,s,t),backing=get(backingPropertyPairs,s,t);
  const bridgeIds=rules.filter(r=>matchesRule(s,t,r)).map(r=>r.id);
  const required=new Set(['X01','X02','X03','X11']);
  for(const n of [source,target])for(const c of n.instanceChecks??[])required.add(c);
  for(const id of bridgeIds)for(const c of rules.find(r=>r.id===id).checks)required.add(c);
  if([source.semanticFamily,target.semanticFamily].some(f=>['view-reference','relation-reference','group'].includes(f)))required.add('X12');
  const annotation=source.qualifiedType==='universal:annotation'?['universal:annotates']:[];
  const disposition=bridgeIds.length?'proposed-conditional-candidate':domain.length||properties.length||backing.length?'proposed-source-semantics-only':'no-specific-semantic-recommendation;explicit-context-only-after-registration';
  const identity=source.semanticFamily==='interaction-role'||target.semanticFamily==='interaction-role'?'lifeline-role-identity-distinct-from-represented-subject;reuse-role-only-when-same-role;no-inferred-equivalence':source.semanticFamily.endsWith('reference')||target.semanticFamily.endsWith('reference')?'resolve-exact-view-or-backing-edge-address;no-copy-or-independent-pointer-writer':s===t?'reuse-same-canonical-instance-across-views;distinct-instances-remain-distinct':'retain-cross-type-identities;reuse-native-source-before-creating-distinct-model;correspondence-never-infers-equivalence';
  pairRows.push({source_type_id:s,target_type_id:t,source_qualified_type:source.qualifiedType,target_qualified_type:target.qualifiedType,source_status:sourceProposed?'proposed-not-installed':'observed-baseline',target_status:targetProposed?'proposed-not-installed':'observed-baseline',source_family:source.semanticFamily,target_family:target.semanticFamily,source_logical_owner:source.owner,target_logical_owner:target.owner,current_availability:'none-with-uninstalled-proposed-endpoint',proposed_domain_edge_ids:domain,proposed_node_property_reference_paths:properties,conditional_backing_relationship_reference_paths:backing,proposed_bridge_rule_ids:bridgeIds,future_generic_context_ids:['universal:relates','universal:custom'],future_conditional_prerequisite_ids:['universal:depends-on'],future_explicit_identity_ids:['universal:is-the-same'],future_annotation_ids:annotation,semantic_disposition:disposition,identity_policy:identity,required_instance_check_ids:[...required].sort(compare)});
  counts.additionalOrderedNodePairs++;
  if(sourceProposed&&targetProposed)counts.proposedToProposedPairs++;else if(sourceProposed)counts.proposedToCurrentPairs++;else counts.currentToProposedPairs++;
  if(s===t)counts.proposedTypeDiagonalPairs++;
  if(domain.length)counts.pairsWithProposedDomainEdges++;
  if(properties.length)counts.pairsWithProposedNodePropertyReferences++;
  if(backing.length)counts.pairsWithConditionalBackingPropertyReferences++;
  counts.proposedDomainEdgeTriples+=domain.length;counts.proposedNodePropertyReferenceTriples+=properties.length;counts.conditionalBackingPropertyReferenceTriples+=backing.length;
  if(bridgeIds.length)counts.pairsWithCuratedBridge++;else counts.pairsWithNoCuratedBridge++;
  if(!domain.length&&!properties.length&&!backing.length&&!bridgeIds.length)counts.pairsWithNoSpecificSemantics++;
  counts.futureAnnotationPairs+=annotation.length?1:0;
  for(const id of bridgeIds)counts.ruleMatchCounts[id]++;
}
assert(counts.additionalOrderedNodePairs===2*250*28+28**2,'Additional pair count mismatch');
assert(counts.currentToProposedPairs===7000&&counts.proposedToCurrentPairs===7000&&counts.proposedToProposedPairs===784,'Expansion block dimensions mismatch');
assert(counts.proposedTypeDiagonalPairs===28&&counts.futureAnnotationPairs===28,'Diagonal/annotation source restriction mismatch');
assert(new Set(pairRows.map(r=>key(r.source_type_id,r.target_type_id))).size===pairRows.length,'Duplicate pair row');
for(const [id,n]of Object.entries(counts.ruleMatchCounts))assert(n>0,'Dead bridge rule '+id);
assert(get(edgePairs,P('use-case:actor'),P('use-case:use-case')).includes('use-case:participates-in'),'Missing actor participation');
assert(!get(edgePairs,P('use-case:actor'),P('use-case:use-case')).includes('use-case:generalizes'),'Generalization expanded into invalid Cartesian cross-kind pair');
assert(get(edgePairs,P('sequence:lifeline'),P('sequence:lifeline')).includes('sequence:message'),'Canonical message edge omitted');
assert(!get(edgePairs,P('sequence:event'),P('sequence:event')).includes('sequence:message'),'Message incorrectly changed to independent event edge');
assert(get(edgePairs,P('class:property'),P('data-type:record')).includes('class:property-type'),'Shared class type reuse missing');
assert(!get(edgePairs,P('class:property'),P('data-type:field')).includes('class:property-type'),'Owned field member incorrectly admitted as a type definition');
assert(get(edgePairs,P('er:attribute'),P('data-type:record')).includes('er:attribute-type'),'Storage-neutral ER record type reuse missing');
assert(!get(edgePairs,P('data-type:collection'),P('data-type:record')).includes('data-type:key-type'),'Map key endpoint widened without declared profile');
assert(get(edgePairs,P('er:key-member'),P('er:attribute')).includes('er:key-member-attribute')&&!get(edgePairs,P('er:key'),P('er:attribute')).includes('er:has-key-member'),'Addressable key member bypassed');
assert(get(backingPropertyPairs,'derived:universal:relation',P('sequence:event')).length===2,'Send/receive backing reference roles collapsed');
assert(!get(propertyPairs,P('sequence:lifeline'),P('sequence:event')).length,'Message event references wrongly placed on role');
assert(referencesOutsideAdditionalPairs.length===1&&referencesOutsideAdditionalPairs[0].referencePath.endsWith('replyToMessageRef'),'Existing pointer-to-pointer exception not documented');

function parseCsv(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;}
    else if(c==='"')quoted=true;
    else if(c===','){row.push(cell);cell='';}
    else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row);}
  const [headers,...body]=rows;return body.filter(r=>r.length===headers.length).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]])));
}
const currentSubsystemRows=parseCsv(read('subsystem-pairs.csv'));
assert(JSON.stringify([...new Set(currentSubsystemRows.map(r=>r.sourceSubsystem))].sort(compare))===JSON.stringify(currentSubsystems),'Baseline subsystem universe drift');
const currentPlanes=Object.fromEntries(currentSubsystemRows.map(r=>[r.sourceSubsystem,r.sourcePlane]));
function subsystemMemberships(n){
  if(proposedSet.has(n.inventoryId))return[n.owner];
  if(n.inventoryId==='native:work_item')return['progress','tasks'];
  if(n.systemId==='universal')return['base'];
  return[n.owner];
}
const belongs=(id,subsystem)=>subsystemMemberships(nodeById.get(id)).includes(subsystem);
const subsystemRows=[];
for(const source of allSubsystems)for(const target of allSubsystems){
  const sourceNew=proposedSubsystems.includes(source),targetNew=proposedSubsystems.includes(target);
  if(!sourceNew&&!targetNew)continue;
  let relation;
  if(source===target){const v=vocabularies.find(v=>v.id===source);relation={role:'intrinsic-proposed-vocabulary',proposal:`Use exact ${v.edgeTypes.length} proposed relation descriptors and its owner/reference/order validation rules.`,gates:'IG01|IG02|IG03|IG04|IG05|IG06',view:specializedViews.filter(v=>v.owner===source).map(v=>v.id).join(' | '),noSpecialBridge:'Node pairs outside exact descriptors/curated rules remain explicit context only after registration.'};}
  else if(sourceNew&&targetNew){const tuple=newPairDefinitions[[source,target].sort(compare).join('|')];assert(tuple,'Missing proposed subsystem pair '+source+' / '+target);const [role,proposal,view,noSpecialBridge]=tuple;relation={role,proposal,view,noSpecialBridge,gates:'IG01|IG03|IG04|IG05|IG06'};}
  else relation=existingIntegration(sourceNew?source:target,sourceNew?target:source);
  const matchingRules=rules.filter(r=>r.sourceTypes.some(id=>belongs(id,source))&&r.targetTypes.some(id=>belongs(id,target))||r.sourceTypes.some(id=>belongs(id,target))&&r.targetTypes.some(id=>belongs(id,source))).map(r=>r.id);
  const directEdges=[...edgeByQualified.values()].filter(e=>e.connections.some(c=>belongs(nodeByQualified.get(c.source).inventoryId,source)&&belongs(nodeByQualified.get(c.target).inventoryId,target))).map(e=>e.qualifiedType).sort(compare);
  const referencePaths=propertyReferences.filter(r=>r.ownerType.split(':')[0]===source&&r.targets.some(q=>(q.startsWith('edge:')?q.split(':')[1]:nodeByQualified.get(q).systemId)===target)).map(r=>r.ownerType+'.'+r.path);
  subsystemRows.push({source_subsystem:source,target_subsystem:target,source_status:sourceNew?'proposed-not-installed':'observed-baseline',target_status:targetNew?'proposed-not-installed':'observed-baseline',source_plane:sourceNew?familyCases[source].focus:currentPlanes[source],target_plane:targetNew?familyCases[target].focus:currentPlanes[target],role:relation.role,current_availability:'No proposed subsystem/type is installed by this analysis.',proposed_relations_or_responsibility:relation.proposal,proposed_edge_ids_in_this_direction:directEdges,proposed_property_paths_in_this_direction:referencePaths,candidate_rule_ids_in_either_stored_direction:[...new Set(matchingRules)].sort(compare),direction_policy:'This is a directed reader/interface cell. Preserve the exact canonical stored direction from the edge/property/rule catalog; inverse navigation reads the same fact, never a second editable inverse.',no_special_bridge_or_boundary:relation.noSpecialBridge,useful_view_or_case:relation.view,required_integration_gates:relation.gates});
}
assert(subsystemRows.length===23**2-18**2&&subsystemRows.length===205,'Additional subsystem cell count mismatch');
assert(new Set(subsystemRows.map(r=>key(r.source_subsystem,r.target_subsystem))).size===205,'Duplicate subsystem cell');
counts.additionalDirectedSubsystemCells=subsystemRows.length;
counts.proposedToProposedSubsystemCells=subsystemRows.filter(r=>r.source_status==='proposed-not-installed'&&r.target_status==='proposed-not-installed').length;
counts.crossCurrentProposedSubsystemCells=subsystemRows.length-counts.proposedToProposedSubsystemCells;
counts.typeCountsByVocabulary=Object.fromEntries(vocabularies.map(v=>[v.id,v.nodeTypes.length]));
counts.edgeCountsByVocabulary=Object.fromEntries(vocabularies.map(v=>[v.id,v.edgeTypes.length]));

const csv=Buffer.from(toCsv(pairHeaders,pairRows),'utf8');
const gzip=gzipSync(csv,{level:9,mtime:0});gzip.writeUInt32LE(0,4);
assert(gunzipSync(gzip).equals(csv)&&gzip.readUInt32LE(4)===0,'Deterministic gzip check failed');
const subsystemCsv=toCsv(Object.keys(subsystemRows[0]),subsystemRows);
counts.nodeCsvBytes=csv.length;counts.nodeGzipBytes=gzip.length;
counts.nodeCsvSha256=createHash('sha256').update(csv).digest('hex');counts.nodeGzipSha256=createHash('sha256').update(gzip).digest('hex');
counts.subsystemCsvSha256=createHash('sha256').update(subsystemCsv).digest('hex');
const catalog={
  schema:'dot-local-proposed-modeling-expansion/v1',baseline:baseline.baseline,status:'design-proposal-only;not-runtime-implementation',proposedVersion:proposalVersion,
  scope:'Five finite, separately owned vocabulary proposals. Current 250 canonical types and their 62,500 baseline rows are unchanged. No full UML, JSON Schema, ER/database or Mermaid conformance is claimed.',
  inputSha256:{'node-types.json':createHash('sha256').update(read('node-types.json')).digest('hex'),'subsystem-pairs.csv':createHash('sha256').update(read('subsystem-pairs.csv')).digest('hex')},
  scalarPropertyPolicy:'Every proposed node/edge property uses the current scalar PropertySpec shape; linkable fields, properties, operations, parameters and ordered key members are separate canonical nodes. Arrays here describe the catalog, not nested values in a source object properties bag.',
  ownerFieldSemantics:baseline.ownerFieldSemantics,
  representationPolicy:'Prefer the existing canonical native/architecture subject and a compatible read-only representation. A distinct new model is justified by distinct structure/meaning, not a shape change. Class enums reuse data-type:enum; packages/schema frames use explicit context groups instead of extra core types. ER modelLevel is source semantic state and cannot change when a view is switched.',
  identityPolicy:'Same source reappears across graph/table/compartment/sequence views. A member row is not a copied field. Distinct lifeline roles remain distinct even if they represent one subject. Mappings and aliases never imply equivalence.',
  sequenceAuthority:{message:'Only sequence:message edge is mutable; no message node type.',order:'Explicit precedes plus declared send/receive, execution and fragment constraints. Coordinates/displayOrder/source-file order are not semantic order.',references:'Scalar canonical object references with exact target rules; derived relation pointers retain message identity.',deferred:'Found/lost/gated/create/destroy/timed interactions and full UML trace semantics are outside this first subset.'},
  vocabularies,proposedNodes,propertyReferences,referencesOutsideAdditionalPairs,bridgeRules:rules,instanceChecks:checks,specializedViews,integrationGates,
  reuseBaselineRulesForNewBackingEdges:['BR04','BR05','BR12','BR15','BR18','BR27'],
  futureSharedPolicy:{availability:'Conditional on registration, compatible mounted profile, endpoint resolution and owner guards; none is declared available for uninstalled types.',context:['universal:relates','universal:custom'],prerequisite:'universal:depends-on only for authored prerequisite meaning; no task/date side effect.',identity:'universal:is-the-same only for a deliberate same-thing assertion between distinct instances; never generated from class/type/mapping/label similarity.',annotation:'universal:annotates only from existing universal:annotation; no proposed type gains annotation authority.',grouping:'Collection/context membership is explicit and non-owning unless backed by the exact domain owner relation. Group/pool linked-overlap painting never creates membership.'},
  subsystemUniverse:{observed:currentSubsystems,proposed:proposedSubsystems,all:allSubsystems,nodeSubsystemNote:'Canonical work_item is shared by Tasks and Progress in subsystem navigation, but occurs once in the node universe. Infrastructure subsystem cells describe adapters, not invented business node populations.'},
  sources:[
    {kind:'repository',path:'src/subsystems/base/notation.ts',supports:'Scalar source properties, exact vocabulary dependencies/nodeReferences and endpoint constraints.'},
    {kind:'repository',path:'src/subsystems/domain-objects/storage.ts',supports:'Current known-owner list and fallback routing; new owner directories need registration.'},
    {kind:'repository',path:'src/diagrams/contracts.ts',supports:'Current finite renderer/interaction contracts and separate source/occurrence identity.'},
    {kind:'primary-public',url:'https://www.omg.org/spec/UML/2.5.1',supports:'Reference point for the UML family; these vocabulary names/checks are an application proposal, not the complete OMG metamodel.'},
    {kind:'primary-public',url:'https://www.omg.org/certification/uml/UML2-Foundation.pdf',supports:'OMG identifies properties/operations/parameters, interaction concepts and use-case concepts as separate UML topics; the proposal uses its own finite storage design.'},
    {kind:'primary-public',url:'https://json-schema.org/draft/2020-12/json-schema-core',supports:'Shared by-reference and recursive structural schemas motivate bounded type reuse; full JSON Schema semantics are not implemented.'},
    {kind:'primary-public',url:'https://json-schema.org/draft/2020-12/json-schema-validation',supports:'Presence/type/enum/structural constraints are distinct; scalar application contract does not equal full JSON Schema.'},
    {kind:'primary-public',url:'https://www.postgresql.org/docs/current/ddl-constraints.html',supports:'Optional relational reference example for multi-column key/foreign-key constraints; it does not define the storage-neutral core or execute DDL.'},
  ],
  checksPerformed:['Unique 250 observed +28 proposed IDs; no sequence message node','Every exact proposed endpoint and scalar property/reference resolves','Explicit use-case same-kind generalization pairs, canonical message edge and shared class/ER types checked','No existing-existing node or subsystem row re-emitted','All 14,784 additional node pairs and205 directed subsystem cells generated once','No dead bridge rules;28 future annotation pairs only from universal annotation','Conditional message property references preserve both send/receive roles; pointer-to-pointer reply documented outside new-type denominator','Deterministic gzip round-trip and modification time zero'],
  counts,
};
fs.writeFileSync(path.join(out,'proposed-modeling-types.json'),JSON.stringify(catalog,null,2)+'\n');
fs.writeFileSync(path.join(out,'expansion-subsystem-pairs.csv'),subsystemCsv);
fs.writeFileSync(path.join(out,'expansion-node-pairs.csv.gz'),gzip);
console.log(JSON.stringify({counts,files:['proposed-modeling-types.json','expansion-subsystem-pairs.csv','expansion-node-pairs.csv.gz']},null,2));
