// Public cache namespace remains 5-integration; program assets follow release version.
importScripts('./shared/offline/public-reading.v1.js', './shared/offline/offline-navigation.v2.js');
installOfflineNavigation({title:"CLC YA",version:'6-update',publicReading:[{path:'offline/',kind:'page',label:'離線閱讀說明'}]});
