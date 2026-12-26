/** Parameterized jq program. It only selects existing identities from the supplied snapshot.
 * The UI shows this exact executable program and the separately bound JSON parameters.
 * Context stages start from named sets, so shared context never becomes a new global frontier.
 */
export const viewPrefillQuery = `# Typed view prefill: bounded traversal of existing model objects.
. as $input
| def setof($ids): reduce $ids[] as $id ({}; .[$id] = true);
  def checked:
    if (.nodes | length) > 2000 then error("Prefill traversal node limit (2000) exceeded. Narrow the query.")
    elif (.edges | length) > 5000 then error("Prefill traversal relationship limit (5000) exceeded. Narrow the query.")
    else . end;
  if $params.requiresModelScope and $input.scope.kind != "model"
  then error("This recorded-link question requires the full loaded model, not a view-scoped query.") else . end
| if any($input.nodes[]; $params.inspectionNodeTypes[.type] and .properties.sourcePartial == true)
  then error("Coverage is unknown because relevant native source records are partial. Repair or reload those records before checking missing links.") else . end
| ($input.nodes | map({key:.id,value:.}) | from_entries) as $allNodes
| ($input.nodes | map(select($params.walkNodeTypes[.type])) | map({key:.id,value:.}) | from_entries) as $nodes
| [$input.edges[] | select($params.walkEdgeTypes[.type] and $nodes[.sourceId] and $nodes[.targetId])] as $links
| (reduce $links[] as $edge ({}; .[$edge.sourceId] += [$edge])) as $out
| (reduce $links[] as $edge ({}; .[$edge.targetId] += [$edge])) as $in
| [$input.edges[] | select($params.inspectionEdgeTypes[.type] and $allNodes[.sourceId] and $allNodes[.targetId])] as $inspectionLinks
| (reduce $inspectionLinks[] as $edge ({}; .[$edge.sourceId] += [$edge])) as $inspectionOut
| (reduce $inspectionLinks[] as $edge ({}; .[$edge.targetId] += [$edge])) as $inspectionIn
| def candidates_in($frontier; $rules; $index; $outgoing; $incoming):
    $frontier | keys[] as $from
    | $rules[] as $rule
    | select($rule.from == null or $rule.from[$index[$from].type])
    | (if $rule.direction == "out" then $outgoing[$from][]? | {edge:., node:.targetId}
       elif $rule.direction == "in" then $incoming[$from][]? | {edge:., node:.sourceId}
       else (($outgoing[$from][]? | {edge:.,node:.targetId}), ($incoming[$from][]? | {edge:.,node:.sourceId})) end)
    | select($rule.edges[.edge.type] and $rule.to[$index[.node].type]);
  def walk($roots; $rules; $depth):
    reduce range(0; $depth) as $hop
      ({nodes:setof($roots), edges:{}, frontier:setof($roots)};
       if (.frontier | length) == 0 then . else
         . as $before
         | reduce candidates_in($before.frontier; $rules; $nodes; $out; $in) as $candidate
             (. + {next:{}};
              .edges[$candidate.edge.id] = true
              | if .nodes[$candidate.node] then . else .nodes[$candidate.node] = true | .next[$candidate.node] = true end
              | checked)
         | .frontier = .next | del(.next)
       end);
  def without_recorded_links($found; $filter):
    if $filter == null then $found + {excluded:{}}
    else [$found.nodes | keys[] | select($filter.nodeTypes[$nodes[.].type])] as $subjects
      | reduce $subjects[] as $id ($found + {nodes:{},excluded:{}};
          if any(candidates_in(setof([$id]); $filter.rules; $allNodes; $inspectionOut; $inspectionIn); true)
          then .excluded[$id] = true else .nodes[$id] = true end)
    end;
  if any($params.anchors | to_entries[]; ($nodes[.value] == null) or ($params.anchorTypes[.key][$nodes[.value].type] != true))
  then error("A prefill anchor is missing or incompatible. Select an existing object and preview again.") else . end
| (if $params.inventory then {nodes:setof($nodes | keys), edges:{}}
   else reduce $params.stages[] as $stage
     ({sets:($params.anchors | with_entries(.value = [.value])), nodes:setof($params.anchors | [.[]]), edges:{}};
      without_recorded_links(walk(.sets[$stage.from] // []; $stage.rules; $stage.depth); $stage.missingLinks) as $found
      | .sets[$stage.id] = ($found.nodes | keys)
      | .nodes |= with_entries(select($found.excluded[.key] != true))
      | .nodes += $found.nodes | .edges += $found.edges | checked)
   end) as $found
| ($found.nodes | keys | map(select($params.nodeTypes[$nodes[.].type]))) as $selected
| setof($selected) as $selectedSet
| [$input.edges[] | select($params.edgeTypes[.type] and $selectedSet[.sourceId] and $selectedSet[.targetId]
    and ($params.inventory or $params.edgeMode == "all" or $found.edges[.id])) | .id] | unique as $edges
| if ($selected | length) > $params.maxNodes then error("Prefill node limit (" + ($params.maxNodes|tostring) + ") exceeded. Narrow the query or raise the maximum.")
  elif ($edges | length) > $params.maxEdges then error("Prefill relationship limit (" + ($params.maxEdges|tostring) + ") exceeded. Narrow the query or raise the maximum.")
  else {nodeIds:$selected, edgeIds:$edges} end`;
