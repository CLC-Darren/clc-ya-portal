// Public cache namespace remains 5-integration; program assets follow release version.
importScripts('./shared/offline/public-reading.v1.js', './shared/offline/offline-navigation.v2.js?v=site-home-20261213');
installOfflineNavigation({title:"CLC YA",version: '7-site-home',publicReading:[{path:'offline/',kind:'page',label:'離線閱讀說明'}]});
