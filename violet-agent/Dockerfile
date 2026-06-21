# Violet Monitoring — metrics agent.
#
# Self-contained, locked-down collection engine. Built once into a local image;
# at runtime it reaches the host's /proc, /sys, etc. and serves metrics only on
# the internal compose network (never published to the host). No outbound
# telemetry, no cloud.
FROM netdata/netdata:stable

# Kill all phone-home / cloud behaviour.
ENV DISABLE_TELEMETRY=1 \
    DO_NOT_TRACK=1 \
    NETDATA_LISTENER_PORT=19999

# Lightweight local config baked into the image (so a volume can't shadow it).
COPY agent.conf /etc/netdata/netdata.conf

EXPOSE 19999
