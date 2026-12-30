/**
 * LoginPage - wrapper for LoginComponent
 */

import React from 'react'
import { Box } from '@mui/material'
import LoginComponent from '../components/LoginComponent'

const LoginPage: React.FC = () => {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <LoginComponent />
    </Box>
  )
}

export default LoginPage
