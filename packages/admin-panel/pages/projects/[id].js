import { useEffect, useState } from 'react';
import axios from 'axios';
import { useRouter } from 'next/router';
import Link from 'next/link';

export default function ProjectPage() {
  const router = useRouter();
  const { id: projectId } = router.query;
  const [project, setProject] = useState(null);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!projectId) return;

    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      return;
    }

    const fetchData = async () => {
      setLoading(true);
      try {
        const projectRes = await axios.get(`http://localhost:3000/projects/${projectId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setProject(projectRes.data);

        const filesRes = await axios.get(`http://localhost:3000/projects/${projectId}/files`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setFiles(filesRes.data);
      } catch (err) {
        console.error('Failed to fetch project data', err);
        setError('Failed to load project data. You may not have permission to view this project.');
        if (err.response && err.response.status === 401) {
          router.push('/login');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [projectId, router]);

  const handleFileChange = (event) => {
    setSelectedFile(event.target.files[0]);
  };

  const handleUpload = async (event) => {
    event.preventDefault();
    if (!selectedFile) return;

    const token = localStorage.getItem('token');
    const formData = new FormData();
    formData.append('file', selectedFile);

    setUploading(true);
    setError('');

    try {
      const res = await axios.post(`http://localhost:3000/files/upload/${projectId}`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${token}`,
        },
      });
      setFiles([...files, res.data]);
      setSelectedFile(null); // Clear selection
    } catch (err) {
      console.error('File upload failed', err);
      setError('File upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (fileId) => {
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`http://localhost:3000/files/download/${fileId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      window.open(res.data.url, '_blank');
    } catch (err) {
      console.error('Failed to get download link', err);
      setError('Could not get download link.');
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  if (error && !project) return <div className="flex items-center justify-center min-h-screen text-red-500">{error}</div>;

  return (
    <div className="min-h-screen bg-gray-100">
      <nav className="flex items-center justify-between p-4 text-white bg-gray-800">
        <Link href="/">
          <a className="text-xl font-bold">Admin Dashboard</a>
        </Link>
      </nav>
      <main className="p-8">
        <h1 className="mb-2 text-3xl font-bold">{project?.name}</h1>
        <p className="mb-6 text-gray-600">Project ID: {project?.id}</p>

        {error && <p className="mb-4 text-red-500">{error}</p>}

        <div className="p-6 mb-8 bg-white rounded-lg shadow-md">
          <h2 className="mb-4 text-2xl font-semibold">Upload File</h2>
          <form onSubmit={handleUpload}>
            <input type="file" onChange={handleFileChange} className="mb-4" />
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="px-4 py-2 font-bold text-white bg-blue-500 rounded hover:bg-blue-700 disabled:bg-gray-400"
            >
              {uploading ? 'Uploading...' : 'Upload'}
            </button>
          </form>
        </div>

        <div className="p-6 bg-white rounded-lg shadow-md">
          <h2 className="mb-4 text-2xl font-semibold">Project Files</h2>
          {files.length > 0 ? (
            <ul>
              {files.map(file => (
                <li key={file.id} className="flex items-center justify-between py-2 border-b">
                  <span>{file.name} ({(file.size / 1024).toFixed(2)} KB)</span>
                  <button
                    onClick={() => handleDownload(file.id)}
                    className="px-3 py-1 text-sm font-semibold text-white bg-green-500 rounded hover:bg-green-700"
                  >
                    Download
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>No files in this project yet.</p>
          )}
        </div>
      </main>
    </div>
  );
}