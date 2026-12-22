// @ts-check
const {createHash}=require('node:crypto')

/** @typedef {{files?:string,feeds?:string}} Revisions */
/** @param {unknown} value */
function revision(value){
  return createHash('sha256').update(JSON.stringify(value)).digest('base64')
}

// The renderer acknowledges only snapshots it actually applied. No per-window
// state is retained by Node, so reloads and cancelled scans need no cleanup.
/**
 * @param {{files:unknown[],feeds:unknown[]|null,downloads:unknown[],online:boolean,synced:boolean}} data
 * @param {Revisions|null} [known]
 */
function scanReply(data,known){
  const revisions={files:revision(data.files),feeds:revision(data.feeds)}
  return {...data,revisions,
    files:known?.files===revisions.files?undefined:data.files,
    feeds:known?.feeds===revisions.feeds?undefined:data.feeds}
}
module.exports={scanReply}
