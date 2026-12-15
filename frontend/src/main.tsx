import React from 'react'
import {createRoot} from 'react-dom/client'
import './index.css'
import App from './Routes'
import {loadSettings} from './lib/settings'
import {refreshLibrary} from './lib/library'

// Files dropped outside a drop zone would make the WebView navigate to them.
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => e.preventDefault())

const container = document.getElementById('root')

const root = createRoot(container!)

Promise.all([loadSettings(), refreshLibrary()]).finally(() => {
    root.render(
        <React.StrictMode>
            <App/>
        </React.StrictMode>
    )
})
