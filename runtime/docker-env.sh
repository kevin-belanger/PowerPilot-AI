# Source this from native services and CLI commands to use the same local engine.
if [ -s "$DATA_DIR/docker-host" ]; then
  DOCKER_HOST=$(cat "$DATA_DIR/docker-host")
  export DOCKER_HOST
  unset DOCKER_CONTEXT
fi
