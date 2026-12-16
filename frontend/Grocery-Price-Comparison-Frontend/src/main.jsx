import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import App from './App.jsx'
import AccountProvider from './features/account/AccountProvider.jsx'
import './index.css'

// A data router supports blocking both link and history navigation for unsaved forms.
const router = createBrowserRouter([{
  path: '*',
  element: <AccountProvider><App /></AccountProvider>,
}])

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
