// The timetable is in the app itself, so it needs nothing from the server.
import { begin } from '/page.js'

begin({ app: 'bus', keys: { trip: 'trip' } })
