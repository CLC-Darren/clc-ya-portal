const {test}=require('node:test');const assert=require('node:assert/strict');const {offlineHomeURLs}=require('./offline-navigation.v2.js');
test('offline home follows native LF mount and matching preview only',()=>{
 for(const [scope,home] of [
 ['https://linfamily.pages.dev/dx/sr/','https://linfamily.pages.dev/'],
 ['https://clc-dx04.pages.dev/ya/','https://clc-dx04.pages.dev/lf/'],
 ['https://integration-offline-entry-20261209.linfamily.pages.dev/dx/ya/','https://integration-offline-entry-20261209.linfamily.pages.dev/'],
 ['https://integration-offline-entry-20261209.clc-dx04.pages.dev/sr/','https://integration-offline-entry-20261209.clc-dx04.pages.dev/lf/'],
 ['https://clc-ya-portal.pages.dev/','https://linfamily.pages.dev/']]){
  const result=offlineHomeURLs(new URL(scope));assert.equal(result.defaultHome,home);assert(result.allowed.includes(home));assert(!result.allowed.includes('https://evil.example/'));
 }
});
