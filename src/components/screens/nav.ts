import { router } from 'expo-router';

// In-app these resolve inside the current tab's stack (shared routes).
export const openAlbum = (id: string, name: string) => router.push({ pathname: '/album/[id]', params: { id, name } });
export const openPlaylist = (id: string, name: string) => router.push({ pathname: '/playlist/[id]', params: { id, name } });
export const openArtist = (id: string, name: string) => router.push({ pathname: '/artist/[id]', params: { id, name } });
export const openGenre = (name: string) => router.push({ pathname: '/genre/[name]', params: { name } });
export const openLiked = () => router.push('/liked');
