import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { Card, CardHeader, CardTitle, CardBody, PageContainer, Button, Input, TextArea } from '../components/common';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { fetchUserProfile, updateUserProfile } from '../store/slices/userSlice';
import { fetchTasks } from '../store/slices/taskSlice';
import { useToast } from '../components/common/Toast';

const UserDetailsContainer = styled(PageContainer)`
  max-width: 1000px;
  padding: ${({ theme }) => theme.spacing.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    padding: ${({ theme }) => theme.spacing.xl};
  }
`;

const HeaderSection = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: ${({ theme }) => theme.spacing.xl};
  padding: ${({ theme }) => theme.spacing.lg} 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    margin-bottom: ${({ theme }) => theme.spacing.xxl};
    padding: ${({ theme }) => theme.spacing.xl} 0;
  }
`;

const LargeAvatar = styled.div<{ $hasImage?: boolean }>`
  width: 80px;
  height: 80px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ $hasImage, theme }) => $hasImage ? 'transparent' : `linear-gradient(135deg, ${theme.colors.primary} 0%, ${theme.colors.secondary} 100%)`};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: ${({ theme }) => theme.fontSize.xxl};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  color: white;
  margin-bottom: ${({ theme }) => theme.spacing.md};
  box-shadow: ${({ theme }) => theme.shadows.lg};
  position: relative;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.3s ease;

  @media (min-width: ${({ theme }) => theme.breakpoints.mobile}) {
    width: 100px;
    height: 100px;
    font-size: ${({ theme }) => theme.fontSize.xxxl};
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    width: 120px;
    height: 120px;
    margin-bottom: ${({ theme }) => theme.spacing.lg};
  }

  &:hover {
    transform: scale(1.05);
    box-shadow: ${({ theme }) => theme.shadows.xl};
  }
`;

const AvatarImage = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: ${({ theme }) => theme.borderRadius.full};
`;

const AvatarOverlay = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.3s ease;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  color: white;
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};

  ${LargeAvatar}:hover & {
    opacity: 1;
  }
`;

const AvatarInput = styled.input`
  display: none;
`;

const UserName = styled.h1`
  margin: 0 0 ${({ theme }) => theme.spacing.sm} 0;
  font-size: ${({ theme }) => theme.fontSize.xl};
  color: ${({ theme }) => theme.colors.text};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    font-size: ${({ theme }) => theme.fontSize.xxxl};
  }
`;

const UserEmail = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing.md} 0;
  color: ${({ theme }) => theme.colors.textLight};
  font-size: ${({ theme }) => theme.fontSize.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    font-size: ${({ theme }) => theme.fontSize.lg};
  }
`;

const UserBio = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.textLight};
  font-size: ${({ theme }) => theme.fontSize.sm};
  max-width: 600px;
  line-height: 1.6;
  padding: 0 ${({ theme }) => theme.spacing.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    font-size: ${({ theme }) => theme.fontSize.md};
    padding: 0;
  }
`;

const CardsGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing.lg};
  margin-bottom: ${({ theme }) => theme.spacing.xl};

  @media (min-width: ${({ theme }) => theme.breakpoints.tablet}) {
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  }
`;

const InfoCard = styled(Card)`
  height: 100%;
`;

const InfoSection = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing.lg};

  &:last-child {
    margin-bottom: 0;
  }
`;

const InfoLabel = styled.div`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  color: ${({ theme }) => theme.colors.textSecondary};
  margin-bottom: ${({ theme }) => theme.spacing.xs};
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const InfoValue = styled.div`
  font-size: ${({ theme }) => theme.fontSize.md};
  color: ${({ theme }) => theme.colors.text};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
`;

const StatsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: ${({ theme }) => theme.spacing.md};
  margin-top: ${({ theme }) => theme.spacing.md};

  @media (min-width: ${({ theme }) => theme.breakpoints.mobile}) {
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: ${({ theme }) => theme.spacing.lg};
  }
`;

const StatItem = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing.md};
  background-color: ${({ theme }) => theme.colors.surfaceLight || theme.colors.surface};
  border-radius: ${({ theme }) => theme.borderRadius.md};
`;

const StatValue = styled.div`
  font-size: ${({ theme }) => theme.fontSize.xxl};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  color: ${({ theme }) => theme.colors.primary};
  margin-bottom: ${({ theme }) => theme.spacing.xs};
`;

const StatLabel = styled.div`
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.colors.textLight};
`;

const Divider = styled.hr`
  border: none;
  border-top: 1px solid ${({ theme }) => theme.colors.border};
  margin: ${({ theme }) => theme.spacing.xl} 0;
`;

const CardHeaderWithButton = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
`;

const SectionButtonGroup = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-top: ${({ theme }) => theme.spacing.md};
`;

const LoadingContainer = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing.xxl};
`;

const ErrorContainer = styled.div`
  padding: ${({ theme }) => theme.spacing.md};
  background-color: ${({ theme }) => theme.colors.danger}20;
  border: 1px solid ${({ theme }) => theme.colors.danger};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  color: ${({ theme }) => theme.colors.danger};
`;


const CompletedTasksSubtitle = styled.p`
  margin: ${({ theme }) => theme.spacing.xs} 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: ${({ theme }) => theme.fontSize.sm};
  line-height: 1.5;
`;

const CompletedTasksTableViewport = styled.div`
  width: 100%;
  overflow-x: auto;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  background: ${({ theme }) => theme.colors.surface};
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 3px;
  }
`;

const CompletedTasksTable = styled.table`
  width: 100%;
  min-width: 1080px;
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
  text-align: left;

  th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: ${({ theme }) => theme.spacing.md};
    background: ${({ theme }) => theme.colors.surfaceLight || theme.colors.surface};
    color: ${({ theme }) => theme.colors.textSecondary};
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
    font-size: 0.72rem;
    font-weight: ${({ theme }) => theme.fontWeight.semibold};
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  td {
    padding: ${({ theme }) => theme.spacing.md};
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
    color: ${({ theme }) => theme.colors.text};
    font-size: ${({ theme }) => theme.fontSize.sm};
    vertical-align: top;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  tbody tr {
    transition: background 0.18s ease;
  }

  tbody tr:hover {
    background: ${({ theme }) => theme.colors.surfaceLight || `${theme.colors.border}35`};
  }

  th:nth-child(1) { width: 27%; }
  th:nth-child(2), th:nth-child(3) { width: 11%; }
  th:nth-child(4) { width: 9%; }
  th:nth-child(5) { width: 13%; }
  th:nth-child(6) { width: 13%; }
  th:nth-child(7) { width: 16%; }
`;

const CompletedTaskMain = styled.div`
  min-width: 0;
`;

const CompletedTaskTitle = styled.div`
  color: ${({ theme }) => theme.colors.text};
  font-size: ${({ theme }) => theme.fontSize.md};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  line-height: 1.4;
  overflow-wrap: anywhere;
`;

const CompletedTaskDescription = styled.div`
  margin-top: ${({ theme }) => theme.spacing.xs};
  color: ${({ theme }) => theme.colors.textSecondary};
  line-height: 1.45;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const CompletedTaskId = styled.div`
  margin-top: ${({ theme }) => theme.spacing.sm};
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 0.72rem;
  font-family: monospace;
  overflow-wrap: anywhere;
`;

const CompletedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.xs};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: #16a34a20;
  color: #16a34a;
  font-size: 0.75rem;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  white-space: nowrap;
`;

const CompletedTaskPill = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 4px 9px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ theme }) => theme.colors.surfaceLight || `${theme.colors.border}55`};
  color: ${({ theme }) => theme.colors.text};
  font-size: 0.75rem;
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  white-space: nowrap;
`;

const CompletedTaskSecondary = styled.div`
  margin-top: ${({ theme }) => theme.spacing.xs};
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 0.75rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
`;

const CompletedTaskCode = styled.code`
  display: block;
  margin-top: ${({ theme }) => theme.spacing.xs};
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 0.72rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const CompletedTaskTags = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.xs};
  margin-top: ${({ theme }) => theme.spacing.sm};
`;

const CompletedTaskTag = styled.span`
  padding: 3px 7px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ theme }) => theme.colors.secondary}20;
  color: ${({ theme }) => theme.colors.secondary};
  font-size: 0.68rem;
`;

const EmptyCompletedTasks = styled.div`
  padding: ${({ theme }) => theme.spacing.xl};
  text-align: center;
  color: ${({ theme }) => theme.colors.textLight};
  border: 1px dashed ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  line-height: 1.6;
`;


export const UserDetails = () => {
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const { profile, isLoading: profileLoading, error: profileError } = useAppSelector((state) => state.user);
  const { tasks, isLoading: tasksLoading } = useAppSelector((state) => state.tasks);
  const { showToast } = useToast();
  
  const [editingSection, setEditingSection] = useState<'personal' | 'account' | 'about' | null>(null);
  const [formData, setFormData] = useState({
    phone: '',
    location: '',
    website: '',
    role: '',
    company: '',
    bio: '',
  });
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  // Fetch profile and tasks when component mounts
  useEffect(() => {
    if (user?.id) {
      dispatch(fetchUserProfile(user.id));
      dispatch(fetchTasks(user.id));
    }
  }, [dispatch, user?.id]);

  // Keep completed tasks separate so the profile can show their full history.
  const completedTasks = useMemo(
    () => tasks.filter((task) => task.completed),
    [tasks]
  );

  // Calculate task statistics
  const taskStats = useMemo(() => {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(task => task.completed).length;
    const pendingTasks = totalTasks - completedTasks;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    return {
      totalTasks,
      completedTasks,
      pendingTasks,
      completionRate,
    };
  }, [tasks]);

  // Format date helper
  const formatDate = (dateString: string | undefined): string => {
    if (!dateString) return 'N/A';
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      });
    } catch {
      return dateString;
    }
  };

  // Format relative time helper
  const formatRelativeTime = (dateString: string | undefined): string => {
    if (!dateString) return 'N/A';
    try {
      const date = new Date(dateString);
      const now = new Date();
      const diffInMs = now.getTime() - date.getTime();
      const diffInMinutes = Math.floor(diffInMs / 60000);
      const diffInHours = Math.floor(diffInMinutes / 60);
      const diffInDays = Math.floor(diffInHours / 24);

      if (diffInMinutes < 1) return 'Just now';
      if (diffInMinutes < 60) return `${diffInMinutes} minute${diffInMinutes > 1 ? 's' : ''} ago`;
      if (diffInHours < 24) return `${diffInHours} hour${diffInHours > 1 ? 's' : ''} ago`;
      if (diffInDays < 7) return `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`;
      return formatDate(dateString);
    } catch {
      return dateString;
    }
  };

  // Initialize form data when profile loads or editing starts
  useEffect(() => {
    if (profile) {
      setFormData({
        phone: profile.phone || '',
        location: profile.location || '',
        website: profile.website || '',
        role: profile.role || '',
        company: profile.company || '',
        bio: profile.bio || '',
      });
      setAvatarPreview(profile.avatarUrl || null);
    }
  }, [profile]);

  // Get display data (use profile if available, fallback to auth user)
  const displayData = useMemo(() => {
    const name = profile?.name || user?.name || 'User';
    const email = profile?.email || user?.email || 'No email';
    const bio = editingSection === 'about' ? formData.bio : (profile?.bio || '');
    const phone = editingSection === 'personal' ? formData.phone : (profile?.phone || 'N/A');
    const location = editingSection === 'personal' ? formData.location : (profile?.location || 'N/A');
    const website = editingSection === 'personal' ? formData.website : (profile?.website || '');
    const role = editingSection === 'account' ? formData.role : (profile?.role || 'N/A');
    const company = editingSection === 'account' ? formData.company : (profile?.company || 'N/A');
    const joinDate = profile?.joinDate ? formatDate(profile.joinDate) : 'N/A';
    const lastActive = profile?.lastActive ? formatRelativeTime(profile.lastActive) : 'N/A';
    const avatarUrl = profile?.avatarUrl || '';

    return {
      name,
      email,
      bio,
      phone,
      location,
      website,
      role,
      company,
      joinDate,
      lastActive,
      avatarUrl,
      accountStatus: 'Active',
      ...taskStats,
    };
  }, [profile, user, taskStats, editingSection, formData]);

  const getInitials = (name: string) => {
    if (!name) return 'U';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file', 'error');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showToast('Image size must be less than 5MB', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      setAvatarPreview(result);
      
      if (!user?.id) return;
      
      dispatch(updateUserProfile({
        userId: user.id,
        avatarUrl: result,
      })).unwrap().then(() => {
        showToast('Profile picture updated successfully!', 'success');
      }).catch((error: any) => {
        showToast(error || 'Failed to update profile picture', 'error');
        setAvatarPreview(profile?.avatarUrl || null);
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (section: 'personal' | 'account' | 'about') => {
    if (!user?.id) return;

    try {
      const updateData: any = { userId: user.id };
      
      if (section === 'personal') {
        updateData.phone = formData.phone || undefined;
        updateData.location = formData.location || undefined;
        updateData.website = formData.website || undefined;
      } else if (section === 'account') {
        updateData.role = formData.role || undefined;
        updateData.company = formData.company || undefined;
      } else if (section === 'about') {
        updateData.bio = formData.bio || undefined;
      }

      await dispatch(updateUserProfile(updateData)).unwrap();
      
      setEditingSection(null);
      showToast('Profile updated successfully!', 'success');
    } catch (error: any) {
      showToast(error || 'Failed to update profile', 'error');
    }
  };

  const handleCancel = (section: 'personal' | 'account' | 'about') => {
    setEditingSection(null);
    // Reset form data from profile for the specific section
    if (profile) {
      if (section === 'personal') {
        setFormData({
          ...formData,
          phone: profile.phone || '',
          location: profile.location || '',
          website: profile.website || '',
        });
      } else if (section === 'account') {
        setFormData({
          ...formData,
          role: profile.role || '',
          company: profile.company || '',
        });
      } else if (section === 'about') {
        setFormData({
          ...formData,
          bio: profile.bio || '',
        });
      }
    }
  };

  const handleEditClick = (section: 'personal' | 'account' | 'about') => {
    setEditingSection(section);
    // Initialize form data for the section being edited
    if (profile) {
      if (section === 'personal') {
        setFormData({
          ...formData,
          phone: profile.phone || '',
          location: profile.location || '',
          website: profile.website || '',
        });
      } else if (section === 'account') {
        setFormData({
          ...formData,
          role: profile.role || '',
          company: profile.company || '',
        });
      } else if (section === 'about') {
        setFormData({
          ...formData,
          bio: profile.bio || '',
        });
      }
    }
  };

  // Loading state
  if (profileLoading && !profile) {
    return (
      <UserDetailsContainer>
        <LoadingContainer>
          Loading user details...
        </LoadingContainer>
      </UserDetailsContainer>
    );
  }

  // Error state
  if (profileError && !profile) {
    return (
      <UserDetailsContainer>
        <Card>
          <CardBody>
            <ErrorContainer>
              Error loading profile: {profileError}
            </ErrorContainer>
          </CardBody>
        </Card>
      </UserDetailsContainer>
    );
  }

  const currentAvatarUrl = avatarPreview || profile?.avatarUrl || '';

  return (
    <UserDetailsContainer>
      <HeaderSection>
        <LargeAvatar 
          $hasImage={!!currentAvatarUrl}
          onClick={() => document.getElementById('avatar-input')?.click()}
        >
          {currentAvatarUrl ? (
            <>
              <AvatarImage src={currentAvatarUrl} alt={displayData.name} />
              <AvatarOverlay>Change Photo</AvatarOverlay>
            </>
          ) : (
            getInitials(displayData.name)
          )}
        </LargeAvatar>
        <AvatarInput
          id="avatar-input"
          type="file"
          accept="image/*"
          onChange={handleAvatarChange}
        />
        <UserName>{displayData.name}</UserName>
        <UserEmail>{displayData.email}</UserEmail>
        {displayData.bio && <UserBio>{displayData.bio}</UserBio>}
      </HeaderSection>

      <CardsGrid>
        <InfoCard>
          <CardHeader>
            <CardHeaderWithButton>
              <CardTitle>Personal Information</CardTitle>
              {editingSection === 'personal' ? (
                <SectionButtonGroup>
                  <Button 
                    size="sm" 
                    onClick={() => handleSave('personal')} 
                    disabled={profileLoading}
                  >
                    {profileLoading ? 'Saving...' : 'Save'}
                  </Button>
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => handleCancel('personal')} 
                    disabled={profileLoading}
                  >
                    Cancel
                  </Button>
                </SectionButtonGroup>
              ) : (
                <Button size="sm" onClick={() => handleEditClick('personal')}>
                  Edit
                </Button>
              )}
            </CardHeaderWithButton>
          </CardHeader>
          <CardBody>
            <InfoSection>
              <InfoLabel>Full Name</InfoLabel>
              <InfoValue>{displayData.name}</InfoValue>
            </InfoSection>
            <InfoSection>
              <InfoLabel>Email Address</InfoLabel>
              <InfoValue>{displayData.email}</InfoValue>
            </InfoSection>
            <InfoSection>
              <InfoLabel>Phone Number</InfoLabel>
              {editingSection === 'personal' ? (
                <Input
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="Enter phone number"
                />
              ) : (
                <InfoValue>{displayData.phone}</InfoValue>
              )}
            </InfoSection>
            <InfoSection>
              <InfoLabel>Location</InfoLabel>
              {editingSection === 'personal' ? (
                <Input
                  type="text"
                  name="location"
                  value={formData.location}
                  onChange={handleChange}
                  placeholder="Enter location"
                />
              ) : (
                <InfoValue>{displayData.location}</InfoValue>
              )}
            </InfoSection>
            <InfoSection>
              <InfoLabel>Website</InfoLabel>
              {editingSection === 'personal' ? (
                <Input
                  type="url"
                  name="website"
                  value={formData.website}
                  onChange={handleChange}
                  placeholder="https://example.com"
                />
              ) : displayData.website && displayData.website !== 'N/A' ? (
                <InfoValue>
                  <a
                    href={displayData.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      color: '#4A90E2',
                      textDecoration: 'none',
                    }}
                  >
                    {displayData.website}
                  </a>
                </InfoValue>
              ) : (
                <InfoValue>N/A</InfoValue>
              )}
            </InfoSection>
          </CardBody>
        </InfoCard>

        <InfoCard>
          <CardHeader>
            <CardHeaderWithButton>
              <CardTitle>Account Information</CardTitle>
              {editingSection === 'account' ? (
                <SectionButtonGroup>
                  <Button 
                    size="sm" 
                    onClick={() => handleSave('account')} 
                    disabled={profileLoading}
                  >
                    {profileLoading ? 'Saving...' : 'Save'}
                  </Button>
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => handleCancel('account')} 
                    disabled={profileLoading}
                  >
                    Cancel
                  </Button>
                </SectionButtonGroup>
              ) : (
                <Button size="sm" onClick={() => handleEditClick('account')}>
                  Edit
                </Button>
              )}
            </CardHeaderWithButton>
          </CardHeader>
          <CardBody>
            <InfoSection>
              <InfoLabel>Role</InfoLabel>
              {editingSection === 'account' ? (
                <Input
                  type="text"
                  name="role"
                  value={formData.role}
                  onChange={handleChange}
                  placeholder="Enter your role"
                />
              ) : (
                <InfoValue>{displayData.role}</InfoValue>
              )}
            </InfoSection>
            <InfoSection>
              <InfoLabel>Company</InfoLabel>
              {editingSection === 'account' ? (
                <Input
                  type="text"
                  name="company"
                  value={formData.company}
                  onChange={handleChange}
                  placeholder="Enter company name"
                />
              ) : (
                <InfoValue>{displayData.company}</InfoValue>
              )}
            </InfoSection>
            <InfoSection>
              <InfoLabel>Account Status</InfoLabel>
              <InfoValue>
                <span
                  style={{
                    color: '#50C878',
                    fontWeight: 600,
                  }}
                >
                  {displayData.accountStatus}
                </span>
              </InfoValue>
            </InfoSection>
            <InfoSection>
              <InfoLabel>Member Since</InfoLabel>
              <InfoValue>{displayData.joinDate}</InfoValue>
            </InfoSection>
            <InfoSection>
              <InfoLabel>Last Active</InfoLabel>
              <InfoValue>{displayData.lastActive}</InfoValue>
            </InfoSection>
          </CardBody>
        </InfoCard>
      </CardsGrid>

      <Card>
        <CardHeader>
          <CardTitle>Statistics</CardTitle>
        </CardHeader>
        <CardBody>
          {tasksLoading ? (
            <LoadingContainer>
              Loading statistics...
            </LoadingContainer>
          ) : (
            <StatsGrid>
              <StatItem>
                <StatValue>{displayData.totalTasks}</StatValue>
                <StatLabel>Total Tasks</StatLabel>
              </StatItem>
              <StatItem>
                <StatValue>{displayData.completedTasks}</StatValue>
                <StatLabel>Completed</StatLabel>
              </StatItem>
              <StatItem>
                <StatValue>{displayData.pendingTasks}</StatValue>
                <StatLabel>Pending</StatLabel>
              </StatItem>
              <StatItem>
                <StatValue>
                  {displayData.completionRate}%
                </StatValue>
                <StatLabel>Completion Rate</StatLabel>
              </StatItem>
            </StatsGrid>
          )}
        </CardBody>
      </Card>

      <Divider />

      <Card>
        <CardHeader>
          <CardHeaderWithButton>
            <div>
              <CardTitle>Completed Tasks ({completedTasks.length})</CardTitle>
              <CompletedTasksSubtitle>
                A history of finished work, task details, rewards, and available on-chain records.
              </CompletedTasksSubtitle>
            </div>
            <CompletedBadge>✓ {completedTasks.length} completed</CompletedBadge>
          </CardHeaderWithButton>
        </CardHeader>
        <CardBody>
          {tasksLoading ? (
            <LoadingContainer>Loading completed tasks...</LoadingContainer>
          ) : completedTasks.length === 0 ? (
            <EmptyCompletedTasks>
              No completed tasks yet. Tasks you finish will appear here with their details and reward information.
            </EmptyCompletedTasks>
          ) : (
            <CompletedTasksTableViewport
              role="region"
              aria-label="Completed tasks history table"
              tabIndex={0}
            >
              <CompletedTasksTable>
                <thead>
                  <tr>
                    <th scope="col">Task</th>
                    <th scope="col">Created</th>
                    <th scope="col">Deadline</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Assignee</th>
                    <th scope="col">Reward</th>
                    <th scope="col">On-chain details</th>
                  </tr>
                </thead>
                <tbody>
                  {completedTasks.map((task) => {
                    // Older tasks may not contain optional reward or blockchain metadata.
                    const taskDetails = task as typeof task & {
                      createdAt?: string | Date | null;
                      dueDate?: string | Date | null;
                      priority?: string | null;
                      description?: string | null;
                      tags?: string[] | null;
                      hasWeb3Reward?: boolean;
                      rewardAmount?: string | number | null;
                      rewardToken?: string | null;
                      transactionHash?: string | null;
                      blockchainTaskId?: string | number | null;
                      badgeTokenId?: string | number | null;
                      assignee?: string | null;
                    };

                    const hasCryptoReward = Boolean(taskDetails.hasWeb3Reward);
                    const rewardAmount = taskDetails.rewardAmount;
                    const rewardToken = taskDetails.rewardToken?.trim();
                    const rewardDescription = !hasCryptoReward
                      ? 'No crypto reward'
                      : rewardAmount !== null && rewardAmount !== undefined && String(rewardAmount).trim() !== ''
                        ? `${rewardAmount} ${rewardToken ? `Token · ${rewardToken}` : 'ETH'}`
                        : 'Web3 reward · amount unavailable';

                    const createdAt = taskDetails.createdAt
                      ? formatDate(String(taskDetails.createdAt))
                      : 'Not available';
                    const dueDate = taskDetails.dueDate
                      ? formatDate(String(taskDetails.dueDate))
                      : 'No deadline';
                    const transactionHash = taskDetails.transactionHash || '';
                    const shortTransactionHash = transactionHash.length > 22
                      ? `${transactionHash.slice(0, 10)}…${transactionHash.slice(-8)}`
                      : transactionHash;
                    const assignee = taskDetails.assignee || '';
                    const shortAssignee = assignee.length > 20
                      ? `${assignee.slice(0, 10)}…${assignee.slice(-6)}`
                      : assignee;
                    const hasOnChainDetails = Boolean(
                      taskDetails.blockchainTaskId !== null && taskDetails.blockchainTaskId !== undefined
                    ) || Boolean(transactionHash) || Boolean(
                      taskDetails.badgeTokenId !== null && taskDetails.badgeTokenId !== undefined
                    );

                    return (
                      <tr key={task.id}>
                        <td>
                          <CompletedTaskMain>
                            <CompletedTaskTitle>{task.title || 'Untitled task'}</CompletedTaskTitle>
                            <CompletedTaskDescription>
                              {taskDetails.description?.trim() || 'No description provided.'}
                            </CompletedTaskDescription>
                            <CompletedTaskId title={task.id}>ID: {task.id}</CompletedTaskId>
                            {taskDetails.tags && taskDetails.tags.length > 0 && (
                              <CompletedTaskTags>
                                {taskDetails.tags.map((tag, index) => (
                                  <CompletedTaskTag key={`${task.id}-tag-${index}`}>{tag}</CompletedTaskTag>
                                ))}
                              </CompletedTaskTags>
                            )}
                          </CompletedTaskMain>
                        </td>
                        <td>{createdAt}</td>
                        <td>{dueDate}</td>
                        <td>
                          <CompletedTaskPill>{taskDetails.priority || 'Medium'}</CompletedTaskPill>
                        </td>
                        <td>
                          {assignee ? (
                            <span title={assignee}>{shortAssignee}</span>
                          ) : (
                            <CompletedTaskSecondary>Unassigned</CompletedTaskSecondary>
                          )}
                        </td>
                        <td>
                          {hasCryptoReward ? (
                            <>
                              <CompletedTaskPill>{rewardAmount ?? 'Amount unavailable'} {rewardToken ? 'Token' : 'ETH'}</CompletedTaskPill>
                              {rewardToken && (
                                <CompletedTaskSecondary title={rewardToken}>
                                  Token: {rewardToken.length > 18 ? `${rewardToken.slice(0, 10)}…${rewardToken.slice(-6)}` : rewardToken}
                                </CompletedTaskSecondary>
                              )}
                              <CompletedTaskSecondary>Web3 reward enabled</CompletedTaskSecondary>
                            </>
                          ) : (
                            <CompletedTaskSecondary>{rewardDescription}</CompletedTaskSecondary>
                          )}
                        </td>
                        <td>
                          {hasOnChainDetails ? (
                            <>
                              {taskDetails.blockchainTaskId !== null && taskDetails.blockchainTaskId !== undefined && (
                                <CompletedTaskSecondary>
                                  Blockchain task: #{taskDetails.blockchainTaskId}
                                </CompletedTaskSecondary>
                              )}
                              {taskDetails.badgeTokenId !== null && taskDetails.badgeTokenId !== undefined && (
                                <CompletedTaskSecondary>
                                  Badge token: #{taskDetails.badgeTokenId}
                                </CompletedTaskSecondary>
                              )}
                              {transactionHash && (
                                <CompletedTaskCode title={transactionHash}>
                                  Tx: {shortTransactionHash}
                                </CompletedTaskCode>
                              )}
                            </>
                          ) : (
                            <CompletedTaskSecondary>No on-chain record</CompletedTaskSecondary>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </CompletedTasksTable>
            </CompletedTasksTableViewport>
          )}
        </CardBody>
      </Card>

      <Divider />

      <Card>
        <CardHeader>
          <CardHeaderWithButton>
            <CardTitle>About</CardTitle>
            {editingSection === 'about' ? (
              <SectionButtonGroup>
                <Button 
                  size="sm" 
                  onClick={() => handleSave('about')} 
                  disabled={profileLoading}
                >
                  {profileLoading ? 'Saving...' : 'Save'}
                </Button>
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => handleCancel('about')} 
                  disabled={profileLoading}
                >
                  Cancel
                </Button>
              </SectionButtonGroup>
            ) : (
              <Button size="sm" onClick={() => handleEditClick('about')}>
                Edit
              </Button>
            )}
          </CardHeaderWithButton>
        </CardHeader>
        <CardBody>
          <InfoSection>
            <InfoLabel>Bio</InfoLabel>
            {editingSection === 'about' ? (
              <TextArea
                name="bio"
                value={formData.bio}
                onChange={handleChange}
                placeholder="Tell us about yourself..."
                style={{ minHeight: '100px' }}
              />
            ) : (
              <InfoValue $lineHeight="1.8" $marginTop={true}>
                {displayData.bio || 'No bio available'}
              </InfoValue>
            )}
          </InfoSection>
        </CardBody>
      </Card>
    </UserDetailsContainer>
  );
};

