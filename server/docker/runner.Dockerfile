# Minimal, non-root image used ONLY to compile and run student C++ code
# inside a locked-down container (see src/execution/dockerRunner.js for the
# resource limits applied at `docker run` time: no network, capped
# memory/CPU/pids, read-only rootfs, dropped capabilities).
FROM gcc:13-bookworm

RUN useradd --uid 1000 --no-create-home --shell /usr/sbin/nologin sandbox

USER sandbox
WORKDIR /sandbox
