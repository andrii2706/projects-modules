/**
 * Local development: the API of «Керування проєктами» listens on 3403 (next to the portal 3401 and «Військовий облік»
 * 3400), away from the usual 3000 of other projects. In containers the address comes from API_INTERNAL_URL.
 */
export const LOCAL_API_URL = 'http://localhost:3403';
