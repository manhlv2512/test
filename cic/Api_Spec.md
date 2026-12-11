1. API Login

curl --location 'https://internal-api-uat.tpb.vn/csi/authentication/v1/GetToken' \
--header 'Content-Type: application/json' \
--data-raw '{
    "Username": "DEV5",
    "Password": "Abc@123"
}'

2. API query
curl --location 'https://internal-api-uat.tpb.vn/csi/cic-gw/v1/get-sr-realtime' \
--header 'Authorization: Bearer {cic_token}' \
--header 'Content-Type: application/json' \
--data '{
    "TransID":"asdfsdf12312",
    "Info": {
        "API_SOURCEAPPID": "EB.IT"
    },
    "Data": {
        "USER_CREATE": "srapproval",
        "USER_APPROVAL": "srapproval",
        "CheckInHouse": 0,
        "MaSP": "S11T", OR R11T
        "CCCD_HoChieu": "010000000305",
        "MSDN_QDTL_GPDT": "",
        "TenKH": "Nguyễn Văn 305",
        "MucDich": 1, //Defailt
        "LoaiGT": 1,
        "MaxEffectiveDays": 30
    }
}'

3. API download

curl --location 'https://internal-api-uat.tpb.vn/csi/cic-gw/v1/download-file' \
--header 'Authorization: Bearer {cic_token}' \
--header 'Content-Type: application/json' \
--data '{
    "Info": {
        "API_SOURCEAPPID": "EB.IT"
    },
    "Data": {
        "KenhTraCuu": "CIC_RT",
        "YcIDs": [
            "TPB260616.0014.R11T"
        ],
        "UserAction": "1"
    }
}'