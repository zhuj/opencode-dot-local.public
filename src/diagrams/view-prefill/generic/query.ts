/** One inspectable jq implementation for the two separately declared generic dialogs.
 * Traversal is bounded and fail-closed; no partial selection or fabricated relationship is emitted.
 */
export const selectionPrefillQuery = `# Selection view: inspect existing compatible objects and recorded links only.
. as $input
| def setof($ids): reduce $ids[] as $id ({}; .[$id] = true);
  def checked:
    if (.nodes | length) > 2000 then error("Prefill traversal node limit (2000) exceeded. Narrow the query.")
    elif (.edges | length) > 5000 then error("Prefill traversal relationship limit (5000) exceeded. Narrow the query.")
    else . end;
  if $input.scope.kind != "model" then error("This selection query requires the whole loaded model. Preview it with model scope.") else . end
| ($input.nodes | map(select($params.nodeTypes[.type])) | map({key:.id,value:.}) | from_entries) as $nodes
| [$input.edges[] | select($params.edgeTypes[.type] and $nodes[.sourceId] and $nodes[.targetId])] | sort_by(.id) as $links
| (reduce $links[] as $edge ({}; .[$edge.sourceId] += [$edge])) as $out
| (reduce $links[] as $edge ({}; .[$edge.targetId] += [$edge])) as $in
| ($params.seeds | unique) as $seeds
| if ($seeds | length) == 0 or any($seeds[]; $nodes[.] == null)
  then error("A selected starting object is missing or excluded by the chosen node types. Reload or revise the selection and preview again.") else . end
| def candidates($frontier; $direction):
    $frontier | keys[] as $from
    | (if $direction == "out" then $out[$from][]? | {edge:.,node:.targetId,from:$from}
       elif $direction == "in" then $in[$from][]? | {edge:.,node:.sourceId,from:$from}
       else (($out[$from][]? | {edge:.,node:.targetId,from:$from}), ($in[$from][]? | {edge:.,node:.sourceId,from:$from})) end);
  def expand($direction; $depth):
    reduce range(0; $depth) as $hop ({nodes:setof($seeds),edges:{},frontier:setof($seeds)};
      if (.frontier | length) == 0 then . else
        . as $before
        | reduce candidates($before.frontier; $direction) as $candidate (. + {next:{}};
            .edges[$candidate.edge.id] = true
            | if .nodes[$candidate.node] then . else .nodes[$candidate.node] = true | .next[$candidate.node] = true end
            | checked)
        | .frontier = .next | del(.next)
      end);
  def search_checked:
    if (.seenNodes | length) > 2000 then error("Prefill traversal node limit (2000) exceeded. Narrow the query.")
    elif (.seenEdges | length) > 5000 then error("Prefill traversal relationship limit (5000) exceeded. Narrow the query.")
    elif .work > 100000 then error("[PREFILL_SEARCH_LIMIT] Connecting these objects examined more than 100000 links across path searches. Choose fewer seeds, restrict included types, or use a narrower view. Nothing was added.")
    else . end;
  def nearest($tree; $pending; $seenNodes; $seenEdges; $work):
    reduce range(0; $params.maxPathDepth) as $hop
      ({nodes:$tree,frontier:$tree,parent:{},target:null,targets:[],seenNodes:$seenNodes,seenEdges:$seenEdges,work:$work};
       if .target != null or (.frontier | length) == 0 then . else
         . as $before
         | reduce candidates($before.frontier; "both") as $candidate (. + {next:{}};
             .seenNodes[$candidate.node] = true | .seenEdges[$candidate.edge.id] = true | .work += 1
             | if .nodes[$candidate.node] then . else
                 .nodes[$candidate.node] = true | .next[$candidate.node] = true
                 | .parent[$candidate.node] = {from:$candidate.from,edge:$candidate.edge.id}
               end | search_checked)
         | .frontier = .next | del(.next)
         | [.frontier | keys[] | select($pending[.])] as $targets | .targets = $targets | .target = ($targets[0] // null)
       end);
  def trace($parent; $target):
    {current:$target,nodes:{},edges:{}}
    | until(.current == null;
        .current as $id | .nodes[$id] = true
        | if $parent[$id] then .edges[$parent[$id].edge] = true | .current = $parent[$id].from else .current = null end)
    | del(.current);
  def connect:
    reduce range(0; ($seeds | length) - 1) as $step
      ({nodes:setof([$seeds[0]]),edges:{},pending:setof($seeds[1:]),seenNodes:setof($seeds),seenEdges:{},work:0};
       if (.pending | length) == 0 then . else
         . as $before
         | nearest(.nodes; .pending; .seenNodes; .seenEdges; .work) as $search
         | if $search.target == null then
             if any(candidates($search.frontier; "both"); $search.nodes[.node] != true)
             then error("[PREFILL_PATH_DEPTH] No connecting path was found within " + ($params.maxPathDepth|tostring)
               + " relationships of the connected group. Increase the path bound or revise included types. Unconnected selected IDs: " + ($before.pending|keys|tojson) + ". Nothing was added.")
             else error("[PREFILL_DISCONNECTED] No recorded path connects all selected objects in the loaded graph using the chosen node and relationship types. Choose another scope or fewer objects. Unconnected selected IDs: " + ($before.pending|keys|tojson) + ". Nothing was added.") end
           else (reduce $search.targets[] as $target ({nodes:{},edges:{}};
               trace($search.parent; $target) as $part | .nodes += $part.nodes | .edges += $part.edges)) as $path
             | .nodes += $path.nodes | .edges += $path.edges
             | .pending |= with_entries(select($path.nodes[.key] != true))
             | .seenNodes = $search.seenNodes | .seenEdges = $search.seenEdges | .work = $search.work | checked
           end
       end);
  (if $params.mode == "connect" then connect
   else expand("in"; $params.incomingDepth) as $incoming | expand("out"; $params.outgoingDepth) as $outgoing
     | {nodes:($incoming.nodes + $outgoing.nodes),edges:($incoming.edges + $outgoing.edges)} | checked end) as $found
| ($found.nodes | keys) as $selected
| [$links[] | select($found.nodes[.sourceId] and $found.nodes[.targetId] and ($params.edgeMode == "all" or $found.edges[.id])) | .id] | unique as $edges
| if ($selected | length) > $params.maxNodes then error("Prefill node limit (" + ($params.maxNodes|tostring) + ") exceeded. Narrow the query or raise the maximum.")
  elif ($edges | length) > $params.maxEdges then error("Prefill relationship limit (" + ($params.maxEdges|tostring) + ") exceeded. Narrow the query or raise the maximum.")
  else {nodeIds:$selected,edgeIds:$edges} end`;
