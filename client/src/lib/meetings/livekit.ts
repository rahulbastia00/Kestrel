export function externalRoomUrl(serverUrl: string, token: string): string {
  const params = new URLSearchParams({ url: serverUrl, token });
  return `https://meet.livekit.io/custom?${params.toString()}`;
}
