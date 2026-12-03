Получение актуального статуса остановки
```js
const { XMLParser } = require('fast-xml-parser');
const buildRequest = (stopId, requestToken) => `<?xml version='1.0' encoding='utf-8'?><soap:Envelope xmlns:xsi='http://www.w3.org/2001/XMLSchema-instance' xmlns:xsd='http://www.w3.org/2001/XMLSchema' xmlns:soap='http://schemas.xmlsoap.org/soap/envelope/'><soap:Body><CNR_GetRealDepartures xmlns='http://PublicService/'><id>${stopId}</id><s>${requestToken}</s></CNR_GetRealDepartures></soap:Body></soap:Envelope>`
module.exports = {
    post: async (req,res) => {
        const { id, requestToken, cookieToken } = req.body;
        const parser = new XMLParser({
            parseAttributeValue: true,
            ignoreAttributes: false,
        });
        
        try {
            const busesData = await fetch('http://rkm.mzdik.radom.pl/PublicService.asmx', {
                method: 'post',
                headers: {
                    'content-type':'text/xml;charset=UTF-8',
                    'origin': 'inot.dev',
                    'cookie': 'ASP.NET_SessionId='+cookieToken,
                    'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
                    'soapaction': 'http://PublicService/CNR_GetRealDepartures'
                },
                body: buildRequest(id, requestToken)
            });
            const busesText = await busesData.text();

            const json = parser.parse(busesText);
            if (!json['soap:Envelope']['soap:Body'].CNR_GetRealDeparturesResponse.CNR_GetRealDeparturesResult) {
                return res.status(401).json({
                    message: 'Token expired.'
                });
            }
            const stop = json['soap:Envelope']['soap:Body'].CNR_GetRealDeparturesResponse.CNR_GetRealDeparturesResult.Schedules.Stop;
            res.status(200).json({
                name: stop['@_name'],
                buses: stop.Day.R.sort((a,b) => a.S['@_s'] - b.S['@_s']).map(x => ({
                    number: x['@_nr'],
                    to: x['@_dir'],
                    in: x.S['@_tm'],
                    time: x.S['@_t']
                }))
            });
        } catch(error){
            console.log(error)
            res.status(500).json({ message: "Internal server error" });
        }
    }
}
```

Получение cookie token 
```js
const unpacker = require('unpacker')
async function getTokens() {
    const req = await fetch('http://rkm.mzdik.radom.pl/');
    const text = await req.text();
    const firstPart = text.split('<script src="cache/js/')[1];
    const token = firstPart.slice(0, 24);
    const link = 'http://rkm.mzdik.radom.pl/cache/js/'+firstPart.slice(0, 47);
    console.log(token);
    const req1 = await fetch(link);
    const jsText = await req1.text();
    const unpacked = unpacker.unpack(jsText);
    const part = unpacked.split("\\');s=\\'")[1];
    const token2 = part.split("\\';WebSe")[0];
    console.log(token2);
    const response = await fetch('http://rkm.mzdik.radom.pl/PublicService.asmx', {
        method: 'post',
        headers: {
            cookie: 'ASP.NET_SessionId='+token,
            'content-type':'text/xml;charset=UTF-8'
        },
        body: `<?xml version='1.0' encoding='utf-8'?><soap:Envelope xmlns:xsi='http://www.w3.org/2001/XMLSchema-instance' xmlns:xsd='http://www.w3.org/2001/XMLSchema' xmlns:soap='http://schemas.xmlsoap.org/soap/envelope/'><soap:Body><GetStreets xmlns='http://PublicService/'><s>${token2}</s></GetStreets></soap:Body></soap:Envelope>`
    });
    const answ = await response.text();
    return {
        requestToken:token2,
        cookieToken:token
    }
}
module.exports = {
    get: async (req, res) => {
        res.status(200).json(await getTokens())
    }
}
```

Список всех остановок находится в STOPS.json