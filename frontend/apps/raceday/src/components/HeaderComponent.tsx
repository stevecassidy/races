/**
 * HeaderComponent - main navigation and user menu
 */

import React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AppBar,
  Toolbar,
  Typography,
  Button,
  Box,
  Menu,
  MenuItem,
  IconButton,
  Avatar,
} from '@mui/material'
import { useAuth } from '../hooks/useContexts'

const HeaderComponent: React.FC = () => {
  const navigate = useNavigate()
  const { user, isAuthenticated, logout } = useAuth()
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null)

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget)
  }

  const handleMenuClose = () => {
    setAnchorEl(null)
  }

  const handleLogout = () => {
    handleMenuClose()
    logout()
    navigate('/login')
  }

  const handleNavigation = (path: string) => {
    navigate(path)
  }

  return (
    <AppBar position="static">
      <Toolbar>
        <Typography
          variant="h6"
          sx={{ flexGrow: 1, cursor: 'pointer' }}
          onClick={() => handleNavigation('/')}
        >
          Cabici Race Manager
        </Typography>

        {isAuthenticated && user ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Button color="inherit" onClick={() => handleNavigation('/races')}>
              Races
            </Button>
            <Button
              color="inherit"
              onClick={() => handleNavigation('/entries')}
            >
              Entries
            </Button>
            <Button
              color="inherit"
              onClick={() => handleNavigation('/results')}
            >
              Results
            </Button>

            <IconButton onClick={handleMenuOpen} size="small" sx={{ ml: 2 }}>
              <Avatar sx={{ width: 32, height: 32, bgcolor: 'secondary.main' }}>
                {user.first_name?.charAt(0).toUpperCase() || 'U'}
              </Avatar>
            </IconButton>
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleMenuClose}
            >
              <MenuItem disabled>
                {user.first_name} {user.last_name}
              </MenuItem>
              <MenuItem disabled>{user.email}</MenuItem>
              <MenuItem divider />
              <MenuItem onClick={handleLogout}>Logout</MenuItem>
            </Menu>
          </Box>
        ) : (
          <Button color="inherit" onClick={() => handleNavigation('/login')}>
            Sign In
          </Button>
        )}
      </Toolbar>
    </AppBar>
  )
}

export default HeaderComponent
