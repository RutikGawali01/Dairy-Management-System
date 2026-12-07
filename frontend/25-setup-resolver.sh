#!/bin/sh
set -eu

# Extract nameservers from /etc/resolv.conf for Nginx runtime DNS resolution
# (supports both Docker Compose 127.0.0.11 and Railway IPv4/IPv6 internal DNS).
RESOLVERS=$(awk '/^nameserver[ \t]+/ {
  ip = $2
  if (ip ~ /:/) {
    printf "[%s] ", ip
  } else {
    printf "%s ", ip
  }
}' /etc/resolv.conf | sed 's/[[:space:]]*$//')

if [ -z "$RESOLVERS" ]; then
  RESOLVERS="127.0.0.11"
fi

sed -i "s|__NGINX_RESOLVER__|$RESOLVERS|g" /etc/nginx/conf.d/default.conf

