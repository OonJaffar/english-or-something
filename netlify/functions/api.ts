import serverless from 'serverless-http'
import { createApp } from '../../server/app.js'
import { createSupabaseStore } from '../../server/stores/supabase.js'

const app = createApp(createSupabaseStore())
export const handler = serverless(app)
