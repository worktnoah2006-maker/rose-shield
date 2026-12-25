// Starts the background script. Chrome can keep running an old saved copy of a background script when
// the folder is replaced while Chrome is closed, as long as the file has the same name. So this small
// file is renamed for every version (manifest.json, "service_worker"), which makes Chrome load the new one.
importScripts('background.js');
