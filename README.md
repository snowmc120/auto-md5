# BetVip MD5 Signal API

Deployable Node.js API for reading MD5 history and returning a Tài/Xỉu signal.
**This project does not place bets and does not guarantee prediction accuracy.**

## Deploy on Render
1. Create a private GitHub repository and upload these files.
2. Render → New → Web Service → connect repository.
3. Build command: `npm install`
4. Start command: `npm start`
5. Set Environment Variables:
   - `ADMIN_KEY`: long random secret
   - `MD5_SOURCE_URL`: authorized history endpoint URL
   - `MD5_SOURCE_TOKEN`: fresh/rotated token, if the source requires it
6. Deploy. Test `GET /health`.

Do not commit tokens or put them in frontend HTML. The token visible in the old HTML should be revoked/rotated.

## Get current signal
`GET https://YOUR-SERVICE.onrender.com/api/md5/predict`

Header:
`x-api-key: YOUR_ADMIN_KEY`

## Test with history
`POST /api/md5/predict`
Header `x-api-key: YOUR_ADMIN_KEY`
Content-Type: `application/json`

Example body:
```json
{
  "data": [
    {"id":"101","result":"TÀI"},
    {"id":"102","result":"XỈU"},
    {"id":"103","result":"TÀI"},
    {"id":"104","result":"XỈU"},
    {"id":"105","result":"TÀI"}
  ]
}
```

Supported history keys include `list`, `data`, `history`, `records`, `items`.
Each record can contain a result (`resultTruyenThong`, `result`, `tx`, `outcome`, `openResult`), or total/dice fields.
```
