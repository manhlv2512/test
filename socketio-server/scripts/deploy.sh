# Load image vào Docker
# cd /docker-images
# docker load -i node-20-alpine.tar
# Loaded image: node:20-alpine

# Giải nén artifact
cd /u01/taskhub/socket

tar -xzf socketio-dynamic-events-1.0.0.tgz
mv socketio-dynamic-events-1.0.0/ source/
cd source

# Cấu hình
# Điền AUTH_KEY_PAIRS, PORT, SOCKET_PORT...
cp .env source/.env

# Chạy — PULL_POLICY=never để không kéo image từ internet
docker compose --env-file .env up -d