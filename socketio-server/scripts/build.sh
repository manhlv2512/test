# 1. Build artifact
# cd socketio-server
npm run package:offline
# → release/socketio-dynamic-events-1.0.0.tgz

# 2. Download và đóng gói Docker image
# npm run save-image
# → release/node-20-alpine.tar

# 3. Copy source sang server offline
scp -P 9044 release/socketio-dynamic-events-1.0.0.tgz root@10.210.14.69:/u01/taskhub/socket/
scp -P 9044 .env.example root@10.210.14.69:/u01/taskhub/socket/
scp -P 9044 release/node-20-alpine-amd64.tar root@10.210.14.69:/u01/docker-images/