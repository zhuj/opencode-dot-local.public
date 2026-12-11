export const GRAPH_COMMAND_USAGE = `Read-model commands:
  lookup --file <path> --root vault|project [--strict] [--out <dir>]
  impact --of <type:id> [--kinds a,b] [--depth N] [--include-retired=false] [--out <dir>]
  coverage --origin <type> --evidence <type> --kind <kind> [--require-active=false] [--out <dir>]
  diagram [--of <type:id>] [--types a,b] [--kinds a,b] [--title s] [--out <dir>]
  diff --base <dir> --compare <dir> [--ignore-body]`;
