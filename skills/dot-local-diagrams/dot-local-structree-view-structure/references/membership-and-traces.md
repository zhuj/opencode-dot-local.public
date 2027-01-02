# Distinguish membership from evidence

1. Resolve the mounted model, profile, revision and checksum. Walk `parentViewId` from the requested saved view. Report missing parents, cycles and name collisions. Do not infer membership from a prefix or screen position.
2. Compare raw membership in `diagram_get_model` with visible occurrences in `diagram_get_view`, including hidden counts and all pages at the same observation. Restart if the observation changes. A missing occurrence does not establish source absence. An index with no edges can be deliberate.
3. Match native objects by source type and ID and modeled objects by semantic ID. Resolve local occurrence IDs separately. For each hop verify the relationship ID, endpoints and direction. Distinguish a source link omitted from the view from an unverified or missing source link.
4. Follow the same scenario identity across feature and verification branches. A test definition describes a check; only current evidence can establish a result. Report the path, included objects and edges, omissions and unresolved coverage. Do not fill gaps by inventing evidence.
