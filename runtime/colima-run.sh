#!/bin/sh
# Run as the PowerPilot user, in a system LaunchDaemon (no GUI login required).
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
if [ -f "$HOME/.colima/default/colima.yaml" ]; then
  exec colima start --foreground
fi
# Reserve approximately half the host resources, limited to 8 GiB and 4 CPUs.
memory=$(( $(sysctl -n hw.memsize) / 1073741824 / 2 ))
cpus=$(( $(sysctl -n hw.ncpu) / 2 ))
[ "$memory" -ge 2 ] || memory=2
[ "$memory" -le 8 ] || memory=8
[ "$cpus" -ge 1 ] || cpus=1
[ "$cpus" -le 4 ] || cpus=4
exec colima start --foreground --runtime docker --vm-type vz --mount-type virtiofs --memory "$memory" --cpus "$cpus"
