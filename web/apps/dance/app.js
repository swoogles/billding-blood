import { begin } from '/page.js'
import { stage, closeStage, picks } from './stage.js'

begin({ app: 'dance', keys: { screen: 'show', piece: 'piece' }, ops: { stage, closeStage, picks } })
