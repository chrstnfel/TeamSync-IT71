package com.example.studentprojecttracker.utils;

import android.util.Log;

import androidx.annotation.Nullable;

import com.example.studentprojecttracker.models.Note;
import com.example.studentprojecttracker.models.User;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.FirebaseFirestoreException;
import com.google.firebase.firestore.ListenerRegistration;
import com.google.firebase.firestore.Query;
import com.google.firebase.firestore.WriteBatch;
import com.example.studentprojecttracker.models.Project;
import com.example.studentprojecttracker.models.Task;
import com.example.studentprojecttracker.models.FileModel;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class FirestoreHelper {
    private static final String TAG = "FirestoreHelper";

    // Collection names
    public static final String COLLECTION_PROJECTS = "projects";
    public static final String COLLECTION_TASKS = "tasks";
    public static final String COLLECTION_FILES = "files";
    public static final String COLLECTION_USERS = "users";

    private final FirebaseFirestore db;

    public FirestoreHelper() {
        this.db = FirebaseFirestore.getInstance();
    }

    // ==================== PROJECT OPERATIONS ====================

    public interface ProjectCallback {
        void onSuccess(List<Project> projects);
        void onError(String error);
    }

    public interface SingleProjectCallback {
        void onSuccess(Project project);
        void onError(String error);
    }

    /**
     * T2 Create project (UC-02). The project document and its activity log entry
     * are committed in one atomic batch (Section 4.3.3, NFR-09).
     */
    public void createProject(Project project, OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();

        Map<String, Object> projectData = new HashMap<>();
        projectData.put(DataContract.PROJECT_ID, project.getProjectId());
        projectData.put(DataContract.PROJECT_NAME, project.getProjectName());
        projectData.put(DataContract.PROJECT_COURSE_CODE, project.getCourseCode());
        projectData.put(DataContract.PROJECT_DUE_DATE, project.getDueDate());
        projectData.put(DataContract.PROJECT_CREATOR_ID, DataContract.normalizeEmail(project.getCreatorId()));
        projectData.put(DataContract.PROJECT_LEADER_IDS, normalizeEmails(project.getLeaderIds()));
        projectData.put(DataContract.PROJECT_MEMBER_IDS, normalizeEmails(project.getMemberIds()));
        projectData.put(DataContract.PROJECT_MENTOR_IDS, normalizeEmails(project.getMentorIds()));
        projectData.put(DataContract.PROJECT_PROGRESS, project.getProgressPercentage());
        projectData.put(DataContract.CREATED_AT, System.currentTimeMillis());
        projectData.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.set(db.collection(COLLECTION_PROJECTS).document(project.getProjectId()), projectData);
        ActivityLogger.addToBatch(db, batch, project.getProjectId(), opId,
                DataContract.ACTION_PROJECT_CREATED, DataContract.TARGET_PROJECT, project.getProjectId());

        commit(batch, "Project created successfully", listener);
    }

    /** Edit the project's details and membership lists (logged as project_updated). */
    public void updateProject(Project project, OnCompleteListener listener) {
        updateProject(project, DataContract.ACTION_PROJECT_UPDATED,
                DataContract.TARGET_PROJECT, project.getProjectId(), listener);
    }

    /**
     * Updates the project document together with an activity log entry in one
     * atomic batch. Use action/targetId to say what changed, for example
     * ACTION_MEMBER_INVITED with the invited email as targetId (T3).
     */
    public void updateProject(Project project, String action, String targetType, String targetId,
                              OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();

        Map<String, Object> updates = new HashMap<>();
        updates.put(DataContract.PROJECT_NAME, project.getProjectName());
        updates.put(DataContract.PROJECT_COURSE_CODE, project.getCourseCode());
        updates.put(DataContract.PROJECT_DUE_DATE, project.getDueDate());
        updates.put(DataContract.PROJECT_LEADER_IDS, normalizeEmails(project.getLeaderIds()));
        updates.put(DataContract.PROJECT_MEMBER_IDS, normalizeEmails(project.getMemberIds()));
        updates.put(DataContract.PROJECT_MENTOR_IDS, normalizeEmails(project.getMentorIds()));
        updates.put(DataContract.PROJECT_PROGRESS, project.getProgressPercentage());
        updates.put(DataContract.UPDATED_AT, System.currentTimeMillis());
        updates.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.update(db.collection(COLLECTION_PROJECTS).document(project.getProjectId()), updates);
        ActivityLogger.addToBatch(db, batch, project.getProjectId(), opId, action, targetType, targetId);

        commit(batch, "Project updated successfully", listener);
    }

    public interface OperationCallback {
        void onSuccess();
        void onError(String error);
    }

    /** Replaces the member list (used when a member is removed), logged in the same batch. */
    public void updateProjectMembers(String projectId, List<String> memberIds, OperationCallback callback) {
        updateProjectList(projectId, DataContract.PROJECT_MEMBER_IDS, memberIds,
                DataContract.ACTION_MEMBER_REMOVED, callback);
    }

    /** Replaces the leader (Project Manager) list, logged in the same batch. */
    public void updateProjectLeaders(String projectId, List<String> leaderIds, OperationCallback callback) {
        updateProjectList(projectId, DataContract.PROJECT_LEADER_IDS, leaderIds,
                DataContract.ACTION_LEADERS_CHANGED, callback);
    }

    private void updateProjectList(String projectId, String field, List<String> emails,
                                   String action, OperationCallback callback) {
        String opId = ActivityLogger.newOpId();

        Map<String, Object> updates = new HashMap<>();
        updates.put(field, normalizeEmails(emails));
        updates.put(DataContract.UPDATED_AT, System.currentTimeMillis());
        updates.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.update(db.collection(COLLECTION_PROJECTS).document(projectId), updates);
        ActivityLogger.addToBatch(db, batch, projectId, opId, action,
                DataContract.TARGET_PROJECT, projectId);

        batch.commit()
                .addOnSuccessListener(aVoid -> {
                    Log.d(TAG, action + " committed with log " + opId);
                    if (callback != null) callback.onSuccess();
                })
                .addOnFailureListener(e -> {
                    // Atomic batch: neither the change nor the log entry was saved.
                    Log.e(TAG, action + " failed, nothing was saved", e);
                    if (callback != null) callback.onError(friendlyError(e));
                });
    }

    /** Commits a record + log batch and reports the result. */
    private void commit(WriteBatch batch, String successMessage, OnCompleteListener listener) {
        batch.commit()
                .addOnSuccessListener(aVoid -> {
                    Log.d(TAG, successMessage);
                    if (listener != null) listener.onComplete(true, successMessage);
                })
                .addOnFailureListener(e -> {
                    // Atomic batch: neither the change nor the log entry was saved.
                    Log.e(TAG, "Batch failed, nothing was saved", e);
                    if (listener != null) listener.onComplete(false, friendlyError(e));
                });
    }

    /** Turns a Security Rules rejection into the message from Section 4.3.4. */
    private static String friendlyError(Exception e) {
        if (e instanceof FirebaseFirestoreException
                && ((FirebaseFirestoreException) e).getCode()
                == FirebaseFirestoreException.Code.PERMISSION_DENIED) {
            return "You are not allowed to do this in this project.";
        }
        return e.getMessage();
    }

    private static List<String> normalizeEmails(List<String> emails) {
        List<String> result = new ArrayList<>();
        if (emails == null) return result;
        for (String email : emails) {
            String normalized = DataContract.normalizeEmail(email);
            if (normalized != null && !normalized.isEmpty() && !result.contains(normalized)) {
                result.add(normalized);
            }
        }
        return result;
    }

    public void deleteProject(String projectId, OnCompleteListener listener) {
        // Delete the project's tasks first (projects/{projectId}/tasks)
        tasksOf(projectId)
                .get()
                .addOnSuccessListener(querySnapshot -> {
                    for (DocumentSnapshot doc : querySnapshot.getDocuments()) {
                        doc.getReference().delete();
                    }

                    // Then delete the project
                    db.collection(COLLECTION_PROJECTS)
                            .document(projectId)
                            .delete()
                            .addOnSuccessListener(aVoid -> {
                                Log.d(TAG, "Project deleted successfully");
                                if (listener != null) {
                                    listener.onComplete(true, "Project deleted successfully");
                                }
                            })
                            .addOnFailureListener(e -> {
                                Log.e(TAG, "Error deleting project", e);
                                if (listener != null) {
                                    listener.onComplete(false, e.getMessage());
                                }
                            });
                });
    }

    public ListenerRegistration getUserProjects(String userId, boolean isAdvisor, ProjectCallback callback) {
        // FR-14: the query and the Security Rules both use the signed-in email.
        userId = DataContract.normalizeEmail(userId);
        Query query;

        if (isAdvisor) {
            // Advisors see projects they're mentoring
            query = db.collection(COLLECTION_PROJECTS)
                    .whereArrayContains("mentorIds", userId);
        } else {
            // Members see projects they're part of
            query = db.collection(COLLECTION_PROJECTS)
                    .whereArrayContains("memberIds", userId);
        }

        return query.addSnapshotListener((querySnapshot, error) -> {
            if (error != null) {
                Log.e(TAG, "Error getting projects", error);
                if (callback != null) {
                    callback.onError(error.getMessage());
                }
                return;
            }

            List<Project> projects = new ArrayList<>();
            if (querySnapshot != null) {
                for (DocumentSnapshot doc : querySnapshot.getDocuments()) {
                    Project project = documentToProject(doc);
                    if (project != null) {
                        projects.add(project);
                    }
                }
            }
            if (callback != null) {
                callback.onSuccess(projects);
            }
        });
    }

    public void getProject(String projectId, SingleProjectCallback callback) {
        db.collection(COLLECTION_PROJECTS)
                .document(projectId)
                .get()
                .addOnSuccessListener(documentSnapshot -> {
                    if (documentSnapshot.exists()) {
                        Project project = documentToProject(documentSnapshot);
                        if (callback != null) {
                            callback.onSuccess(project);
                        }
                    } else {
                        if (callback != null) {
                            callback.onError("Project not found");
                        }
                    }
                })
                .addOnFailureListener(e -> {
                    Log.e(TAG, "Error getting project", e);
                    if (callback != null) {
                        callback.onError(e.getMessage());
                    }
                });
    }

    // ==================== TASK OPERATIONS ====================

    public interface TaskCallback {
        void onSuccess(List<Task> tasks);
        void onError(String error);
    }

    /** projects/{projectId}/tasks: tasks are stored under their project (Section 4.7). */
    private com.google.firebase.firestore.CollectionReference tasksOf(String projectId) {
        return db.collection(COLLECTION_PROJECTS).document(projectId).collection(DataContract.TASKS);
    }

    /** T4 Create and assign task (UC-05): task + activity log entry in one atomic batch. */
    public void createTask(Task task, OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();

        Map<String, Object> taskData = taskFields(task);
        taskData.put(DataContract.TASK_ID, task.getTaskId());
        taskData.put(DataContract.TASK_PROJECT_ID, task.getProjectId());
        taskData.put(DataContract.TASK_STATUS, DataContract.STATUS_TODO);
        taskData.put(DataContract.TASK_CREATED_BY, DataContract.normalizeEmail(task.getCreatedBy()));
        taskData.put(DataContract.CREATED_AT, System.currentTimeMillis());
        taskData.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.set(tasksOf(task.getProjectId()).document(task.getTaskId()), taskData);
        ActivityLogger.addToBatch(db, batch, task.getProjectId(), opId,
                DataContract.ACTION_TASK_CREATED, DataContract.TARGET_TASK, task.getTaskId());

        commit(batch, "Task created successfully", listener);
    }

    /** Edit a task's details (Project Manager), logged as task_updated. */
    public void updateTask(Task task, OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();

        Map<String, Object> updates = taskFields(task);
        updates.put(DataContract.TASK_STATUS, task.getStatus());
        updates.put(DataContract.UPDATED_AT, System.currentTimeMillis());
        updates.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.update(tasksOf(task.getProjectId()).document(task.getTaskId()), updates);
        ActivityLogger.addToBatch(db, batch, task.getProjectId(), opId,
                DataContract.ACTION_TASK_UPDATED, DataContract.TARGET_TASK, task.getTaskId());

        commit(batch, "Task updated successfully", listener);
    }

    /**
     * T5 Change task status (UC-06): only the Project Manager may do this, which
     * the Security Rules enforce on the server. Status + log in one batch.
     */
    public void updateTaskStatus(Task task, String newStatus, OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();

        Map<String, Object> updates = new HashMap<>();
        updates.put(DataContract.TASK_STATUS, newStatus);
        updates.put(DataContract.UPDATED_AT, System.currentTimeMillis());
        updates.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.update(tasksOf(task.getProjectId()).document(task.getTaskId()), updates);
        ActivityLogger.addToBatch(db, batch, task.getProjectId(), opId,
                DataContract.ACTION_TASK_STATUS_CHANGED, DataContract.TARGET_TASK, task.getTaskId());

        commit(batch, "Status changed to " + newStatus, listener);
    }

    /** Delete a task (Project Manager), with its log entry in the same batch. */
    public void deleteTask(Task task, OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();

        WriteBatch batch = db.batch();
        batch.delete(tasksOf(task.getProjectId()).document(task.getTaskId()));
        ActivityLogger.addToBatch(db, batch, task.getProjectId(), opId,
                DataContract.ACTION_TASK_DELETED, DataContract.TARGET_TASK, task.getTaskId());

        commit(batch, "Task deleted successfully", listener);
    }

    /** The fields a Project Manager edits, in data-contract names. */
    private Map<String, Object> taskFields(Task task) {
        Map<String, Object> data = new HashMap<>();
        data.put(DataContract.TASK_TITLE, task.getTaskName());
        data.put(DataContract.TASK_DESCRIPTION, task.getDescription() != null ? task.getDescription() : "");
        data.put(DataContract.TASK_PRIORITY, task.getPriority());
        data.put(DataContract.TASK_ASSIGNED_TO, DataContract.normalizeEmail(task.getAssigneeId()));
        data.put(DataContract.TASK_DUE_DATE, toTimestamp(task.getDueDate()));
        return data;
    }

    private static com.google.firebase.Timestamp toTimestamp(String dueDate) {
        if (dueDate == null || dueDate.isEmpty()) return null;
        try {
            java.util.Date date = new java.text.SimpleDateFormat(
                    DataContract.DUE_DATE_PATTERN, java.util.Locale.US).parse(dueDate);
            return date == null ? null : new com.google.firebase.Timestamp(date);
        } catch (java.text.ParseException e) {
            Log.w(TAG, "Could not parse due date " + dueDate, e);
            return null;
        }
    }

    private static String fromTimestamp(com.google.firebase.Timestamp ts) {
        if (ts == null) return "";
        return new java.text.SimpleDateFormat(DataContract.DUE_DATE_PATTERN, java.util.Locale.US)
                .format(ts.toDate());
    }

    /** Real-time task list of one project (FR-07, FR-15); scoped to the opened project. */
    public ListenerRegistration getProjectTasks(String projectId, TaskCallback callback) {
        return tasksOf(projectId)
                .addSnapshotListener((querySnapshot, error) -> {
                    if (error != null) {
                        Log.e(TAG, "Error getting tasks", error);
                        if (callback != null) {
                            callback.onError(error.getMessage());
                        }
                        return;
                    }

                    List<Task> tasks = new ArrayList<>();
                    if (querySnapshot != null) {
                        for (DocumentSnapshot doc : querySnapshot.getDocuments()) {
                            Task task = documentToTask(doc);
                            if (task != null) {
                                tasks.add(task);
                            }
                        }
                    }
                    if (callback != null) {
                        callback.onSuccess(tasks);
                    }
                });
    }

    // ==================== CHAT OPERATIONS (M4) ====================

    public interface MessageCallback {
        void onSuccess(List<com.example.studentprojecttracker.models.ChatMessage> messages);
        void onError(String error);
    }

    private com.google.firebase.firestore.CollectionReference messagesOf(String projectId) {
        return db.collection(COLLECTION_PROJECTS).document(projectId).collection(DataContract.MESSAGES);
    }

    /** T6 Send chat message (UC-09): message + activity log entry in one atomic batch. */
    public void sendMessage(String projectId, String senderName, String text, OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();
        com.google.firebase.firestore.DocumentReference ref = messagesOf(projectId).document();

        Map<String, Object> data = new HashMap<>();
        data.put(DataContract.MSG_ID, ref.getId());
        data.put(DataContract.MSG_PROJECT_ID, projectId);
        data.put(DataContract.MSG_SENDER_ID, ActivityLogger.currentActorEmail());
        data.put(DataContract.MSG_SENDER_NAME, senderName);
        data.put(DataContract.MSG_TEXT, text);
        data.put(DataContract.MSG_SENT_AT, com.google.firebase.firestore.FieldValue.serverTimestamp());
        data.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.set(ref, data);
        ActivityLogger.addToBatch(db, batch, projectId, opId,
                DataContract.ACTION_MESSAGE_SENT, DataContract.TARGET_MESSAGE, ref.getId());

        commit(batch, "Message sent", listener);
    }

    /** Real-time chat room of one project, oldest first (FR-08, FR-15). */
    public ListenerRegistration listenMessages(String projectId, MessageCallback callback) {
        return messagesOf(projectId)
                .orderBy(DataContract.MSG_SENT_AT, Query.Direction.ASCENDING)
                .addSnapshotListener((snapshot, error) -> {
                    if (error != null) {
                        Log.e(TAG, "Error listening to messages", error);
                        if (callback != null) callback.onError(friendlyError(error));
                        return;
                    }
                    List<com.example.studentprojecttracker.models.ChatMessage> messages = new ArrayList<>();
                    if (snapshot != null) {
                        for (DocumentSnapshot doc : snapshot.getDocuments()) {
                            // Pending local writes have no server time yet; estimate it.
                            com.google.firebase.Timestamp sentAt = doc.getTimestamp(DataContract.MSG_SENT_AT,
                                    DocumentSnapshot.ServerTimestampBehavior.ESTIMATE);
                            messages.add(new com.example.studentprojecttracker.models.ChatMessage(
                                    doc.getId(),
                                    doc.getString(DataContract.MSG_SENDER_ID),
                                    doc.getString(DataContract.MSG_SENDER_NAME),
                                    doc.getString(DataContract.MSG_TEXT),
                                    sentAt != null ? sentAt.toDate().getTime() : 0,
                                    null));
                        }
                    }
                    if (callback != null) callback.onSuccess(messages);
                });
    }

    // ==================== TEACHER COMMENTS (M7) ====================

    public interface CommentCallback {
        void onSuccess(List<com.example.studentprojecttracker.models.Comment> comments);
        void onError(String error);
    }

    private com.google.firebase.firestore.CollectionReference commentsOf(String projectId) {
        return db.collection(COLLECTION_PROJECTS).document(projectId).collection(DataContract.COMMENTS);
    }

    /** T8 Leave feedback (UC-11): comment + activity log entry in one atomic batch. */
    public void postComment(String projectId, String teacherName, String text, OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();
        com.google.firebase.firestore.DocumentReference ref = commentsOf(projectId).document();

        Map<String, Object> data = new HashMap<>();
        data.put(DataContract.COMMENT_ID, ref.getId());
        data.put(DataContract.COMMENT_PROJECT_ID, projectId);
        data.put(DataContract.COMMENT_TEACHER_ID, ActivityLogger.currentActorEmail());
        data.put(DataContract.COMMENT_TEACHER_NAME, teacherName);
        data.put(DataContract.COMMENT_TEXT, text);
        data.put(DataContract.COMMENT_CREATED_AT, com.google.firebase.firestore.FieldValue.serverTimestamp());
        data.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.set(ref, data);
        ActivityLogger.addToBatch(db, batch, projectId, opId,
                DataContract.ACTION_COMMENT_POSTED, DataContract.TARGET_COMMENT, ref.getId());

        commit(batch, "Feedback posted", listener);
    }

    /** Real-time teacher feedback of one project, newest first (FR-11). */
    public ListenerRegistration listenComments(String projectId, CommentCallback callback) {
        return commentsOf(projectId)
                .orderBy(DataContract.COMMENT_CREATED_AT, Query.Direction.DESCENDING)
                .addSnapshotListener((snapshot, error) -> {
                    if (error != null) {
                        Log.e(TAG, "Error listening to comments", error);
                        if (callback != null) callback.onError(friendlyError(error));
                        return;
                    }
                    List<com.example.studentprojecttracker.models.Comment> comments = new ArrayList<>();
                    if (snapshot != null) {
                        for (DocumentSnapshot doc : snapshot.getDocuments()) {
                            com.google.firebase.Timestamp at = doc.getTimestamp(DataContract.COMMENT_CREATED_AT,
                                    DocumentSnapshot.ServerTimestampBehavior.ESTIMATE);
                            comments.add(new com.example.studentprojecttracker.models.Comment(
                                    doc.getId(),
                                    doc.getString(DataContract.COMMENT_TEACHER_ID),
                                    doc.getString(DataContract.COMMENT_TEACHER_NAME),
                                    doc.getString(DataContract.COMMENT_TEXT),
                                    at != null ? at.toDate().getTime() : 0));
                        }
                    }
                    if (callback != null) callback.onSuccess(comments);
                });
    }

    // ==================== DEADLINE REMINDERS (M9) ====================

    /**
     * T9 Deadline reminder (FR-13): the signed-in user's unfinished tasks in one
     * project that are overdue or due within REMINDER_DAYS. Generated in the app
     * from task due dates (no email or push), so it runs when the app is opened.
     */
    public void getDueSoonTasks(String projectId, TaskCallback callback) {
        String me = ActivityLogger.currentActorEmail();
        long limit = System.currentTimeMillis() + DataContract.REMINDER_DAYS * 24L * 60 * 60 * 1000;

        tasksOf(projectId)
                .whereEqualTo(DataContract.TASK_ASSIGNED_TO, me)
                .get()
                .addOnSuccessListener(snapshot -> {
                    List<Task> due = new ArrayList<>();
                    for (DocumentSnapshot doc : snapshot.getDocuments()) {
                        com.google.firebase.Timestamp dueAt = doc.getTimestamp(DataContract.TASK_DUE_DATE);
                        String status = doc.getString(DataContract.TASK_STATUS);
                        if (dueAt != null && !DataContract.STATUS_DONE.equals(status)
                                && dueAt.toDate().getTime() <= limit) {
                            Task task = documentToTask(doc);
                            if (task != null) due.add(task);
                        }
                    }
                    if (callback != null) callback.onSuccess(due);
                })
                .addOnFailureListener(e -> {
                    Log.e(TAG, "Could not load reminders", e);
                    if (callback != null) callback.onError(friendlyError(e));
                });
    }

    // ==================== FILE OPERATIONS ====================

    public interface FileCallback {
        void onSuccess(List<FileModel> files);
        void onError(String error);
    }

    private com.google.firebase.firestore.CollectionReference filesOf(String projectId) {
        return db.collection(COLLECTION_PROJECTS).document(projectId).collection(DataContract.FILES);
    }

    /**
     * T7 Share file (M5, FR-09 as revised): the file record (name + https link)
     * and its activity log entry are written in one atomic batch.
     */
    public void shareFileLink(String projectId, String fileName, String url, String uploaderName,
                              OnCompleteListener listener) {
        String opId = ActivityLogger.newOpId();
        com.google.firebase.firestore.DocumentReference ref = filesOf(projectId).document();

        Map<String, Object> data = new HashMap<>();
        data.put(DataContract.FILE_ID, ref.getId());
        data.put(DataContract.FILE_PROJECT_ID, projectId);
        data.put(DataContract.FILE_KIND, DataContract.KIND_LINK);
        data.put(DataContract.FILE_NAME, fileName);
        data.put(DataContract.FILE_URL, url);
        data.put(DataContract.FILE_UPLOADED_BY, ActivityLogger.currentActorEmail());
        data.put(DataContract.FILE_UPLOADER_NAME, uploaderName);
        data.put(DataContract.FILE_UPLOADED_AT, com.google.firebase.firestore.FieldValue.serverTimestamp());
        data.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.set(ref, data);
        ActivityLogger.addToBatch(db, batch, projectId, opId,
                DataContract.ACTION_FILE_SHARED, DataContract.TARGET_FILE, ref.getId());

        commit(batch, "File shared", listener);
    }

    /**
     * T7 Upload file (M5, FR-09): Cloud Storage needs the Blaze plan, so the file
     * content is split into chunks of up to 900 KB stored under
     * files/{fileId}/chunks. The file record, every chunk and the activity log
     * entry are written in ONE atomic batch, so a file can never be half-saved
     * or saved without its log entry (NFR-09). Files are limited to 5 MB so the
     * whole batch stays under Firestore's 10 MiB request limit.
     */
    public void uploadFile(String projectId, String fileName, String mimeType, byte[] bytes,
                           String uploaderName, OnCompleteListener listener) {
        if (bytes.length == 0 || bytes.length > DataContract.MAX_UPLOAD_BYTES) {
            if (listener != null) listener.onComplete(false, "Files must be 5 MB or less.");
            return;
        }
        String opId = ActivityLogger.newOpId();
        com.google.firebase.firestore.DocumentReference ref = filesOf(projectId).document();
        int chunkCount = (bytes.length + DataContract.CHUNK_BYTES - 1) / DataContract.CHUNK_BYTES;

        Map<String, Object> data = new HashMap<>();
        data.put(DataContract.FILE_ID, ref.getId());
        data.put(DataContract.FILE_PROJECT_ID, projectId);
        data.put(DataContract.FILE_KIND, DataContract.KIND_UPLOAD);
        data.put(DataContract.FILE_NAME, fileName);
        data.put(DataContract.FILE_MIME, mimeType != null ? mimeType : "application/octet-stream");
        data.put(DataContract.FILE_SIZE, bytes.length);
        data.put(DataContract.FILE_CHUNK_COUNT, chunkCount);
        data.put(DataContract.FILE_UPLOADED_BY, ActivityLogger.currentActorEmail());
        data.put(DataContract.FILE_UPLOADER_NAME, uploaderName);
        data.put(DataContract.FILE_UPLOADED_AT, com.google.firebase.firestore.FieldValue.serverTimestamp());
        data.put(DataContract.LAST_OP_ID, opId);

        WriteBatch batch = db.batch();
        batch.set(ref, data);
        for (int i = 0; i < chunkCount; i++) {
            int from = i * DataContract.CHUNK_BYTES;
            int to = Math.min(bytes.length, from + DataContract.CHUNK_BYTES);
            Map<String, Object> chunk = new HashMap<>();
            chunk.put(DataContract.CHUNK_INDEX, i);
            chunk.put(DataContract.CHUNK_DATA,
                    com.google.firebase.firestore.Blob.fromBytes(java.util.Arrays.copyOfRange(bytes, from, to)));
            batch.set(ref.collection(DataContract.CHUNKS).document(String.valueOf(i)), chunk);
        }
        ActivityLogger.addToBatch(db, batch, projectId, opId,
                DataContract.ACTION_FILE_UPLOADED, DataContract.TARGET_FILE, ref.getId());

        commit(batch, "File uploaded", listener);
    }

    public interface BytesCallback {
        void onSuccess(byte[] bytes);
        void onError(String error);
    }

    /** Reads an uploaded file's chunks in order and joins them back together. */
    /**
     * Delete a shared file: its chunks, its record and a file_deleted log entry in
     * one batch (same as the web). The Security Rules allow this only for the
     * member who shared the file and for the Project Manager.
     */
    public void deleteFile(String projectId, FileModel file, OnCompleteListener listener) {
        com.google.firebase.firestore.DocumentReference ref = filesOf(projectId).document(file.getFileId());
        ref.collection(DataContract.CHUNKS).get().addOnCompleteListener(t -> {
            if (!t.isSuccessful() && file.isUpload()) {
                listener.onComplete(false, t.getException() != null ? t.getException().getMessage() : "Could not read the file");
                return;
            }
            String opId = ActivityLogger.newOpId();
            WriteBatch batch = db.batch();
            if (t.isSuccessful() && t.getResult() != null) {
                for (DocumentSnapshot c : t.getResult().getDocuments()) batch.delete(c.getReference());
            }
            batch.delete(ref);
            ActivityLogger.addToBatch(db, batch, projectId, opId,
                    DataContract.ACTION_FILE_DELETED, DataContract.TARGET_FILE, file.getFileId());
            commit(batch, "File deleted", listener);
        });
    }

    public void downloadFile(String projectId, FileModel file, BytesCallback callback) {
        filesOf(projectId).document(file.getFileId()).collection(DataContract.CHUNKS)
                .orderBy(DataContract.CHUNK_INDEX)
                .get()
                .addOnSuccessListener(snapshot -> {
                    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                    for (DocumentSnapshot doc : snapshot.getDocuments()) {
                        com.google.firebase.firestore.Blob part = doc.getBlob(DataContract.CHUNK_DATA);
                        if (part != null) {
                            byte[] b = part.toBytes();
                            out.write(b, 0, b.length);
                        }
                    }
                    byte[] all = out.toByteArray();
                    if (file.getSizeBytes() > 0 && all.length != file.getSizeBytes()) {
                        callback.onError("The file is incomplete. Try again when you are online.");
                    } else {
                        callback.onSuccess(all);
                    }
                })
                .addOnFailureListener(e -> callback.onError(friendlyError(e)));
    }

    /** Real-time file list of one project, newest first (FR-09, FR-15). */
    public ListenerRegistration getProjectFiles(String projectId, FileCallback callback) {
        return filesOf(projectId)
                .orderBy(DataContract.FILE_UPLOADED_AT, Query.Direction.DESCENDING)
                .addSnapshotListener(com.google.firebase.firestore.MetadataChanges.INCLUDE,
                        (querySnapshot, error) -> {
                    if (error != null) {
                        Log.e(TAG, "Error getting files", error);
                        if (callback != null) callback.onError(friendlyError(error));
                        return;
                    }

                    List<FileModel> files = new ArrayList<>();
                    if (querySnapshot != null) {
                        for (DocumentSnapshot doc : querySnapshot.getDocuments()) {
                            FileModel file = documentToFile(doc);
                            if (file != null) files.add(file);
                        }
                    }
                    if (callback != null) callback.onSuccess(files);
                });
    }

    // ==================== USER OPERATIONS ====================

    public interface UserCallback {
        void onSuccess(User user);
        void onError(String error);
    }

    public void saveUserProfile(User user, OnCompleteListener listener) {
        Map<String, Object> userData = new HashMap<>();
        userData.put("userId", user.getUserId());
        userData.put("name", user.getName());
        userData.put("email", DataContract.normalizeEmail(user.getEmail()));
        userData.put("role", user.getRole());

        // Add photoUrl if it exists
        if (user.getPhotoUrl() != null && !user.getPhotoUrl().isEmpty()) {
            userData.put("photoUrl", user.getPhotoUrl());
        }

        userData.put("updatedAt", System.currentTimeMillis());

        db.collection(COLLECTION_USERS)
                .document(user.getUserId())
                .set(userData)
                .addOnSuccessListener(aVoid -> {
                    Log.d(TAG, "User profile saved successfully");
                    if (listener != null) {
                        listener.onComplete(true, "Profile saved successfully");
                    }
                })
                .addOnFailureListener(e -> {
                    Log.e(TAG, "Error saving user profile", e);
                    if (listener != null) {
                        listener.onComplete(false, e.getMessage());
                    }
                });
    }


    /**
     * T1 Register or log in (M1). Makes sure users/{uid} exists for the signed-in
     * account so teammates can find this user's name by email. Each user only
     * writes their own profile; Security Rules reject writes to other profiles.
     */
    public void ensureOwnProfile(String displayName) {
        com.google.firebase.auth.FirebaseUser authUser =
                com.google.firebase.auth.FirebaseAuth.getInstance().getCurrentUser();
        if (authUser == null) return;

        String uid = authUser.getUid();
        String email = DataContract.normalizeEmail(authUser.getEmail());
        String name = (displayName != null && !displayName.isEmpty()) ? displayName
                : (authUser.getDisplayName() != null ? authUser.getDisplayName() : email);

        db.collection(COLLECTION_USERS).document(uid).get()
                .addOnSuccessListener(doc -> {
                    if (doc.exists()) return;
                    Map<String, Object> userData = new HashMap<>();
                    userData.put(DataContract.USER_ID, uid);
                    userData.put(DataContract.USER_NAME, name);
                    userData.put(DataContract.USER_EMAIL, email);
                    userData.put(DataContract.USER_ROLE, "member");
                    userData.put(DataContract.UPDATED_AT, System.currentTimeMillis());
                    db.collection(COLLECTION_USERS).document(uid).set(userData)
                            .addOnFailureListener(e -> Log.e(TAG, "Could not create own profile", e));
                })
                .addOnFailureListener(e -> Log.e(TAG, "Could not read own profile", e));
    }

    public void getUserProfile(String userId, UserCallback callback) {
        db.collection(COLLECTION_USERS)
                .document(userId)
                .get()
                .addOnSuccessListener(documentSnapshot -> {
                    if (documentSnapshot.exists()) {
                        try {
                            String id = documentSnapshot.getString("userId");
                            String name = documentSnapshot.getString("name");
                            String email = documentSnapshot.getString("email");
                            String role = documentSnapshot.getString("role");
                            String photoUrl = documentSnapshot.getString("photoUrl");

                            User user = new User(id, name, email, role, photoUrl);
                            if (callback != null) {
                                callback.onSuccess(user);
                            }
                        } catch (Exception e) {
                            Log.e(TAG, "Error parsing user document", e);
                            if (callback != null) {
                                callback.onError(e.getMessage());
                            }
                        }
                    } else {
                        if (callback != null) {
                            callback.onError("User not found");
                        }
                    }
                })
                .addOnFailureListener(e -> {
                    Log.e(TAG, "Error getting user profile", e);
                    if (callback != null) {
                        callback.onError(e.getMessage());
                    }
                });
    }

    /**
     * Get user profile by email (queries the email field instead of document ID)
     */
    public void getUserProfileByEmail(String email, UserCallback callback) {
        email = DataContract.normalizeEmail(email);
        db.collection(COLLECTION_USERS)
                .whereEqualTo("email", email)
                .limit(1)
                .get()
                .addOnSuccessListener(querySnapshot -> {
                    if (!querySnapshot.isEmpty()) {
                        DocumentSnapshot doc = querySnapshot.getDocuments().get(0);
                        try {
                            String id = doc.getString("userId");
                            String name = doc.getString("name");
                            String userEmail = doc.getString("email");
                            String role = doc.getString("role");
                            String photoUrl = doc.getString("photoUrl");

                            User user = new User(id, name, userEmail, role, photoUrl);
                            if (callback != null) {
                                callback.onSuccess(user);
                            }
                        } catch (Exception e) {
                            Log.e(TAG, "Error parsing user document", e);
                            if (callback != null) {
                                callback.onError(e.getMessage());
                            }
                        }
                    } else {
                        if (callback != null) {
                            callback.onError("User not found");
                        }
                    }
                })
                .addOnFailureListener(e -> {
                    Log.e(TAG, "Error getting user profile by email", e);
                    if (callback != null) {
                        callback.onError(e.getMessage());
                    }
                });
    }

    // ==================== NOTE OPERATIONS ====================
    public interface NoteCallback {
        void onSuccess(List<Note> notes);
        void onError(String error);
    }

    public void addProjectNote(String projectId, Note note, @Nullable OnCompleteListener listener) {
        db.collection(COLLECTION_PROJECTS)
                .document(projectId)
                .collection("notes")
                .document(note.getNoteId())
                .set(note)
                .addOnSuccessListener(aVoid -> {
                    if (listener != null) listener.onComplete(true, "Note saved successfully");
                })
                .addOnFailureListener(e -> {
                    Log.e(TAG, "Error saving note", e);
                    if (listener != null) listener.onComplete(false, e.getMessage());
                });
    }

    /**
     * Delete a note
     */
    public void deleteProjectNote(String projectId, String noteId, @Nullable OnCompleteListener listener) {
        db.collection(COLLECTION_PROJECTS)
                .document(projectId)
                .collection("notes")
                .document(noteId)
                .delete()
                .addOnSuccessListener(aVoid -> {
                    if (listener != null) listener.onComplete(true, "Note deleted successfully");
                })
                .addOnFailureListener(e -> {
                    Log.e(TAG, "Error deleting note", e);
                    if (listener != null) listener.onComplete(false, e.getMessage());
                });
    }

    /**
     * Listen for real-time notes
     */
    public ListenerRegistration getProjectNotes(String projectId, NoteCallback callback) {
        Query query = db.collection(COLLECTION_PROJECTS)
                .document(projectId)
                .collection("notes")
                .orderBy("timestamp");

        return query.addSnapshotListener((querySnapshot, error) -> {
            if (error != null) {
                if (callback != null) callback.onError(error.getMessage());
                return;
            }

            List<Note> notes = new ArrayList<>();
            if (querySnapshot != null) {
                for (DocumentSnapshot doc : querySnapshot.getDocuments()) {
                    Note note = doc.toObject(Note.class);
                    if (note != null) notes.add(note);
                }
            }

            if (callback != null) callback.onSuccess(notes);
        });
    }


    // ==================== HELPER METHOD FOR TYPE-SAFE LIST CONVERSION ====================

    @SuppressWarnings("unchecked")
    private List<String> getStringList(DocumentSnapshot doc, String field) {
        Object obj = doc.get(field);
        if (obj instanceof List<?>) {
            List<?> list = (List<?>) obj;
            List<String> result = new ArrayList<>();
            for (Object item : list) {
                if (item instanceof String) {
                    result.add((String) item);
                }
            }
            return result;
        }
        return new ArrayList<>();
    }

    // ==================== HELPER METHODS ====================

    private Project documentToProject(DocumentSnapshot doc) {
        try {
            String projectId = doc.getString("projectId");
            String projectName = doc.getString("projectName");
            String courseCode = doc.getString("courseCode");
            String dueDate = doc.getString("dueDate");
            String creatorId = doc.getString("creatorId");

            Project project = new Project(projectId, projectName, courseCode, dueDate, creatorId);

            // Use helper method for type-safe list conversion
            List<String> leaderIds = getStringList(doc, "leaderIds");
            if (!leaderIds.isEmpty()) {
                project.setLeaderIds(leaderIds);
            }

            List<String> memberIds = getStringList(doc, "memberIds");
            if (!memberIds.isEmpty()) {
                project.setMemberIds(memberIds);
            }

            List<String> mentorIds = getStringList(doc, "mentorIds");
            if (!mentorIds.isEmpty()) {
                project.setMentorIds(mentorIds);
            }

            Long progress = doc.getLong("progressPercentage");
            if (progress != null) {
                project.setProgressPercentage(progress.intValue());
            }

            return project;
        } catch (Exception e) {
            Log.e(TAG, "Error parsing project document", e);
            return null;
        }
    }

    private Task documentToTask(DocumentSnapshot doc) {
        try {
            return new Task(
                    doc.getId(),
                    doc.getString(DataContract.TASK_TITLE),
                    doc.getString(DataContract.TASK_DESCRIPTION),
                    doc.getString(DataContract.TASK_PRIORITY),
                    doc.getString(DataContract.TASK_ASSIGNED_TO),
                    null, // display name is looked up from users/
                    fromTimestamp(doc.getTimestamp(DataContract.TASK_DUE_DATE)),
                    doc.getString(DataContract.TASK_STATUS),
                    doc.getString(DataContract.TASK_PROJECT_ID),
                    doc.getString(DataContract.TASK_CREATED_BY)
            );
        } catch (Exception e) {
            Log.e(TAG, "Error parsing task document", e);
            return null;
        }
    }

    private FileModel documentToFile(DocumentSnapshot doc) {
        try {
            com.google.firebase.Timestamp at = doc.getTimestamp(DataContract.FILE_UPLOADED_AT,
                    DocumentSnapshot.ServerTimestampBehavior.ESTIMATE);
            Long size = doc.getLong(DataContract.FILE_SIZE);
            return new FileModel(
                    doc.getId(),
                    doc.getString(DataContract.FILE_KIND),
                    doc.getString(DataContract.FILE_NAME),
                    doc.getString(DataContract.FILE_URL),
                    doc.getString(DataContract.FILE_MIME),
                    size != null ? size : 0,
                    at != null ? at.toDate().getTime() : 0,
                    doc.getString(DataContract.FILE_UPLOADED_BY),
                    doc.getString(DataContract.FILE_UPLOADER_NAME),
                    doc.getMetadata().hasPendingWrites());
        } catch (Exception e) {
            Log.e(TAG, "Error parsing file document", e);
            return null;
        }
    }

    // ==================== CALLBACK INTERFACE ====================

    public interface OnCompleteListener {
        void onComplete(boolean success, String message);
    }
}