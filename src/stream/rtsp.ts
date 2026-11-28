// VeezBot - veezbot.com
/** ffmpeg input of an RTSP camera (or a Frigate / go2rtc restream), shared by the video and audio publishers. */
export function rtspInput(url: string): string[] {
  // TCP: a lost UDP packet corrupts the picture until the next keyframe.
  return ['-fflags', 'nobuffer+discardcorrupt', '-rtsp_transport', 'tcp', '-i', url];
}
