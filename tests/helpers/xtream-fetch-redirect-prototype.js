'use strict';

function request(fetchImpl, url) {
 if(typeof fetchImpl!=='function')throw new Error('FETCH_UNAVAILABLE');
 return fetchImpl(url,{method:'GET',credentials:'omit',redirect:'error'});
}

module.exports={request:request};
