import { useEffect, useState } from 'react';
import axios from 'axios';
import { useRouter } from 'next/router';
import Link from 'next/link';

export default function Home() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      return;
    }

    const fetchProjects = async () => {
      try {
        const res = await axios.get('http://localhost:3000/projects', {
          headers: { Authorization: `Bearer ${token}` },
        });
        setProjects(res.data);
      } catch (error) {
        console.error('Failed to fetch projects', error);
        // Handle token expiry by redirecting to login
        if (error.response && error.response.status === 401) {
          localStorage.removeItem('token');
          router.push('/login');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchProjects();
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem('token');
    router.push('/login');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p>Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <nav className="flex items-center justify-between p-4 text-white bg-gray-800">
        <h1 className="text-xl font-bold">Admin Dashboard</h1>
        <button
          onClick={handleLogout}
          className="px-4 py-2 font-bold text-white bg-red-500 rounded hover:bg-red-700"
        >
          Logout
        </button>
      </nav>
      <main className="p-8">
        <h2 className="mb-6 text-3xl font-semibold">Your Projects</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {projects.length > 0 ? (
            projects.map((project) => (
              <Link key={project.id} href={`/projects/${project.id}`}>
                <a className="block p-6 bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow">
                  <h3 className="mb-2 text-xl font-bold">{project.name}</h3>
                  <p className="text-sm text-gray-500">ID: {project.id}</p>
                </a>
              </Link>
            ))
          ) : (
            <p>You don't have any projects yet.</p>
          )}
        </div>
      </main>
    </div>
  );
}